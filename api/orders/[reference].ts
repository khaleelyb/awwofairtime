import { createAdminClient } from "../_lib/supabase.js";
import { getServerConfig } from "../_lib/config.js";
import type { ApiRequest, ApiResponse } from "../_lib/http.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const reference = Array.isArray(req.query.reference) ? req.query.reference[0] : req.query.reference;
  if (!reference || !/^air_[a-f\d]{32}$/i.test(reference)) {
    return res.status(400).json({ error: "Invalid order reference." });
  }

  const supabase = createAdminClient(getServerConfig());
  const { data: order, error } = await supabase
    .from("airtime_orders")
    .select("status, network, amount_ngn, token, created_at")
    .eq("reference", reference)
    .maybeSingle();

  if (error) {
    console.error("Order status lookup failed:", error.code);
    return res.status(500).json({ error: "Could not check the order status." });
  }
  if (!order) {
    return res.status(404).json({ error: "Order not found." });
  }

  return res.status(200).json(order);
}
