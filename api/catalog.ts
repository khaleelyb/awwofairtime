import { getServerConfig } from "./_lib/config.js";
import { getPlans, verifyCustomer } from "./_lib/vtpass.js";
import type { ApiRequest, ApiResponse } from "./_lib/http.js";
import { services } from "../shared/airtime.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const { service, account, type } = req.query as Record<string, string | undefined>;
  if (req.method !== "GET" || !service || !Object.hasOwn(services, service)) {
    return res.status(400).json({ error: "Unknown service." });
  }
  const config = getServerConfig();
  if (account === undefined) return res.status(200).json({ plans: await getPlans(config, service) });
  if (!/^\d{10,13}$/.test(account)) return res.status(400).json({ error: "Invalid number." });
  return res.status(200).json({ name: await verifyCustomer(config, service, account, type) });
}
