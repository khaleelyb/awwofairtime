import type { getServerConfig } from "./config.js";

type Config = ReturnType<typeof getServerConfig>;
type Variation = { variation_code: string; name: string; variation_amount: string };

export async function getPlans(config: Config, serviceID: string) {
  const response = await fetch(`${config.vtpassBaseUrl}service-variations?serviceID=${encodeURIComponent(serviceID)}`, {
    headers: { "api-key": config.vtpassApiKey, "public-key": config.vtpassPublicKey },
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  // VTpass has used both spellings of this field.
  const list: Variation[] = result.content?.variations ?? result.content?.varations ?? [];
  return list
    .map((v) => ({ code: v.variation_code, name: v.name, amount: Math.ceil(Number(v.variation_amount)) }))
    .filter((p) => p.amount > 0);
}

export async function verifyCustomer(config: Config, serviceID: string, billersCode: string, type?: string) {
  const response = await fetch(`${config.vtpassBaseUrl}merchant-verify`, {
    method: "POST",
    headers: { "api-key": config.vtpassApiKey, "secret-key": config.vtpassSecretKey, "Content-Type": "application/json" },
    body: JSON.stringify({ serviceID, billersCode, ...(type && serviceID.endsWith("-electric") && { type }) }),
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  return result.code === "000" ? (result.content?.Customer_Name as string | undefined) : undefined;
}
