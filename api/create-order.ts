import { createAdminClient } from "./_lib/supabase.js";
import { getServerConfig } from "./_lib/config.js";
import type { ApiRequest, ApiResponse } from "./_lib/http.js";
import { getPlans, verifyCustomer } from "./_lib/vtpass.js";
import { airtimeOrderSchema, categoryOf } from "../shared/airtime.js";
import { randomUUID } from "node:crypto";

type PaystackInitializeResponse = {
  status?: boolean;
  data?: {
    reference?: string;
    authorization_url?: string;
  };
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const parsed = airtimeOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Check the network, phone, amount, and email." });
  }

  const config = getServerConfig();
  const supabase = createAdminClient(config);
  const reference = `air_${randomUUID().replaceAll("-", "")}`;
  const order = parsed.data;

  // Plan prices come from VTpass, never from the browser.
  const category = categoryOf(order.network);
  if (category === "data" || category === "tv") {
    const plan = (await getPlans(config, order.network)).find((p) => p.code === order.variation);
    if (!plan) return res.status(400).json({ error: "That plan is no longer available." });
    order.amountNgn = plan.amount;
  }
  if (category === "tv" || category === "electricity") {
    const name = await verifyCustomer(config, order.network, order.account!, order.variation);
    if (!name) return res.status(400).json({ error: "Smartcard or meter number not found." });
  }

  const { error: insertError } = await supabase.from("airtime_orders").insert({
    reference,
    network: order.network,
    phone: order.phone,
    amount_ngn: order.amountNgn,
    email: order.email,
    billers_code: order.account ?? null,
    variation_code: order.variation ?? null,
    status: "pending_payment",
  });
  if (insertError) {
    console.error("Order insert failed:", insertError.code);
    return res.status(500).json({ error: "Could not create the order. Please try again." });
  }

  const callback = new URL("/", config.appBaseUrl);
  callback.searchParams.set("reference", reference);
  let paystackResponse: Response;
  try {
    paystackResponse = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.paystackSecretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: order.email,
        amount: order.amountNgn * 100,
        currency: "NGN",
        reference,
        callback_url: callback.toString(),
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    await supabase
      .from("airtime_orders")
      .update({ status: "initialization_failed" })
      .eq("reference", reference)
      .eq("status", "pending_payment");
    return res.status(502).json({ error: "Could not reach Paystack. Please try again." });
  }

  const payment = (await paystackResponse.json().catch(() => null)) as PaystackInitializeResponse | null;
  const checkoutUrl = payment?.data?.authorization_url;
  let isCheckoutUrl = false;
  try {
    isCheckoutUrl = new URL(checkoutUrl ?? "").hostname === "checkout.paystack.com";
  } catch {
    isCheckoutUrl = false;
  }
  if (
    !paystackResponse.ok ||
    payment?.status !== true ||
    payment.data?.reference !== reference ||
    !isCheckoutUrl
  ) {
    await supabase
      .from("airtime_orders")
      .update({ status: "initialization_failed" })
      .eq("reference", reference)
      .eq("status", "pending_payment");
    return res.status(502).json({ error: "Could not create a Paystack checkout. Please try again." });
  }

  return res.status(201).json({ reference, authorizationUrl: checkoutUrl });
}
