export type AirtimeEnvironment = "sandbox" | "live";

const vtpassBaseUrls: Record<AirtimeEnvironment, string> = {
  sandbox: "https://sandbox.vtpass.com/api/",
  live: "https://vtpass.com/api/",
};

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing server environment variable: ${name}`);
  }
  return value;
}

export function getServerConfig() {
  const environment = (process.env.AIRTIME_ENVIRONMENT ?? "sandbox").trim().toLowerCase();
  if (environment !== "sandbox" && environment !== "live") {
    throw new Error("AIRTIME_ENVIRONMENT must be sandbox or live.");
  }

  const paystackSecretKey = required("PAYSTACK_SECRET_KEY");
  const expectedPrefix = environment === "live" ? "sk_live_" : "sk_test_";
  if (!paystackSecretKey.startsWith(expectedPrefix)) {
    throw new Error(`PAYSTACK_SECRET_KEY must start with ${expectedPrefix} in ${environment} mode.`);
  }

  const appBaseUrl = (process.env.APP_BASE_URL ?? "http://localhost:3000").trim().replace(/\/+$/, "");
  if (environment === "live" && !appBaseUrl.startsWith("https://")) {
    throw new Error("APP_BASE_URL must use HTTPS in live mode.");
  }

  const supabaseUrl = required("SUPABASE_URL");
  if (!supabaseUrl.startsWith("https://")) {
    throw new Error("SUPABASE_URL must use HTTPS.");
  }

  return {
    environment,
    paystackSecretKey,
    vtpassApiKey: required("VTPASS_API_KEY"),
    vtpassSecretKey: required("VTPASS_SECRET_KEY"),
    vtpassBaseUrl: vtpassBaseUrls[environment],
    vtpassPublicKey: required("VTPASS_PUBLIC_KEY"),
    supabaseUrl,
    supabaseServiceRoleKey: required("SUPABASE_SERVICE_ROLE_KEY"),
    appBaseUrl,
  } as const;
}
