import { createAdminClient } from "./_lib/supabase.js";
import { getServerConfig } from "./_lib/config.js";
import type { ApiRequest, ApiResponse } from "./_lib/http.js";
import {
  generateVtpassRequestId,
  hasValidPaystackSignature,
  isPaymentVerifiedForOrder,
} from "./_lib/paystack.js";

type PaystackEvent = {
  event?: string;
  data?: {
    reference?: string;
  };
};

type PaystackTransaction = {
  status?: string;
  reference?: string;
  amount?: number;
  currency?: string;
};

type VtpassResult = {
  code?: string;
  purchased_code?: string;
  content?: {
    transactions?: {
      status?: string;
    };
  };
};

// Vercel has already read the stream and only replays it to "data"/"end" listeners,
// so "for await" would get an empty body here.
export function readRawBody(req: ApiRequest): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk) => {
      const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += data.length;
      if (total > 65536) reject(new Error("Webhook payload is too large."));
      else chunks.push(data);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function verifyPaystackTransaction(secretKey: string, reference: string): Promise<PaystackTransaction> {
  const response = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
    {
      headers: { Authorization: `Bearer ${secretKey}` },
      signal: AbortSignal.timeout(15000),
    },
  );
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.status !== true || !result.data) {
    throw new Error("Paystack verification failed.");
  }
  return result.data as PaystackTransaction;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const config = getServerConfig();
  let rawBody: Buffer;
  try {
    rawBody = await readRawBody(req);
  } catch {
    return res.status(413).json({ error: "Webhook payload is too large." });
  }

  const signatureHeader = req.headers["x-paystack-signature"];
  const signature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
  if (!hasValidPaystackSignature(rawBody, signature, config.paystackSecretKey)) {
    console.error("Webhook signature rejected. Body bytes:", rawBody.length);
    return res.status(401).json({ error: "Invalid webhook signature." });
  }

  let event: PaystackEvent;
  try {
    event = JSON.parse(rawBody.toString("utf8")) as PaystackEvent;
  } catch {
    return res.status(400).json({ error: "Invalid webhook payload." });
  }

  if (event.event !== "charge.success") {
    return res.status(200).json({ result: "ignored" });
  }
  const reference = event.data?.reference;
  if (!reference || !/^air_[a-f\d]{32}$/i.test(reference)) {
    return res.status(400).json({ error: "Invalid payment reference." });
  }

  const supabase = createAdminClient(config);
  const { data: order, error: orderError } = await supabase
    .from("airtime_orders")
    .select("reference, network, phone, amount_ngn, status, billers_code, variation_code")
    .eq("reference", reference)
    .maybeSingle();

  if (orderError) {
    console.error("Webhook order lookup failed:", orderError.code);
    return res.status(500).json({ error: "Could not load the order." });
  }
  if (!order) {
    return res.status(404).json({ error: "Order not found." });
  }
  if (order.status !== "pending_payment") {
    return res.status(200).json({ result: "already_processed" });
  }

  const payment = await verifyPaystackTransaction(config.paystackSecretKey, reference);
  if (!isPaymentVerifiedForOrder(payment, reference, order.amount_ngn)) {
    return res.status(400).json({ error: "Payment verification did not match the order." });
  }

  const vtpassRequestId = generateVtpassRequestId();
  const { data: claimed, error: claimError } = await supabase.rpc("claim_airtime_vend", {
    p_reference: reference,
    p_request_id: vtpassRequestId,
  });
  if (claimError) {
    console.error("Order claim failed:", claimError.code);
    return res.status(500).json({ error: "Could not claim the order for delivery." });
  }
  if (!claimed) {
    return res.status(200).json({ result: "already_processed" });
  }

  const vtpassResponse = await fetch(`${config.vtpassBaseUrl}pay`, {
    method: "POST",
    headers: {
      "api-key": config.vtpassApiKey,
      "secret-key": config.vtpassSecretKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      request_id: vtpassRequestId,
      serviceID: order.network,
      phone: order.phone,
      amount: order.amount_ngn,
      ...(order.variation_code && {
        variation_code: order.variation_code,
        billersCode: order.billers_code ?? order.phone,
      }),
      ...((order.network === "dstv" || order.network === "gotv") && { subscription_type: "change" }),
    }),
    signal: AbortSignal.timeout(20000),
  });
  const vtpass = (await vtpassResponse.json().catch(() => null)) as VtpassResult | null;
  const fulfilled =
    vtpassResponse.ok &&
    vtpass?.code === "000" &&
    vtpass.content?.transactions?.status === "delivered";
  const pending = vtpass?.code === "099" || vtpass?.content?.transactions?.status === "pending";
  const { error: finishError } = await supabase
    .from("airtime_orders")
    .update({
      status: fulfilled ? "fulfilled" : pending ? "vend_claimed" : "vend_failed",
      token: vtpass?.purchased_code || null,
    })
    .eq("reference", reference)
    .eq("status", "vend_claimed");

  if (finishError) {
    console.error("Order completion update failed:", finishError.code);
    return res.status(500).json({ error: "Could not save the delivery status." });
  }

  return res.status(200).json({ result: fulfilled ? "fulfilled" : "vend_failed" });
}

export const config = {
  api: {
    bodyParser: false,
  },
};
