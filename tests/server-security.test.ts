import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getServerConfig } from "../api/_lib/config";
import {
  generateVtpassRequestId,
  hasValidPaystackSignature,
  isPaymentVerifiedForOrder,
} from "../api/_lib/paystack";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("server environment configuration", () => {
  const baseEnvironment = {
    TELEGRAM_BOT_TOKEN: "unused",
    VTPASS_API_KEY: "test-vtpass-key",
    VTPASS_PUBLIC_KEY: "test-vtpass-public",
    VTPASS_SECRET_KEY: "test-vtpass-secret",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
    APP_BASE_URL: "https://example.com",
  };

  it("defaults to sandbox and requires matching Paystack test credentials", () => {
    for (const [key, value] of Object.entries(baseEnvironment)) vi.stubEnv(key, value);
    vi.stubEnv("AIRTIME_ENVIRONMENT", "sandbox");
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_unit_test");

    expect(getServerConfig().vtpassBaseUrl).toBe("https://sandbox.vtpass.com/api/");
  });

  it("uses live VTpass only with an explicitly selected live mode and key", () => {
    for (const [key, value] of Object.entries(baseEnvironment)) vi.stubEnv(key, value);
    vi.stubEnv("AIRTIME_ENVIRONMENT", "live");
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_live_unit_test");

    expect(getServerConfig().vtpassBaseUrl).toBe("https://vtpass.com/api/");
  });

  it("rejects mismatched payment credentials and insecure live URLs", () => {
    for (const [key, value] of Object.entries(baseEnvironment)) vi.stubEnv(key, value);
    vi.stubEnv("AIRTIME_ENVIRONMENT", "live");
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_unit_test");
    expect(() => getServerConfig()).toThrow("sk_live_");

    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_live_unit_test");
    vi.stubEnv("APP_BASE_URL", "http://example.com");
    expect(() => getServerConfig()).toThrow("HTTPS");
  });
});

describe("Paystack webhook signature and VTpass request ID", () => {
  it("accepts only a successful NGN payment matching the exact order amount", () => {
    const payment = {
      status: "success",
      reference: "air_0123456789abcdef0123456789abcdef",
      amount: 50000,
      currency: "NGN",
    };

    expect(isPaymentVerifiedForOrder(payment, payment.reference, 500)).toBe(true);
    expect(isPaymentVerifiedForOrder({ ...payment, amount: 49999 }, payment.reference, 500)).toBe(false);
    expect(isPaymentVerifiedForOrder({ ...payment, currency: "USD" }, payment.reference, 500)).toBe(false);
  });

  it("accepts only a valid HMAC-SHA512 signature", () => {
    const body = Buffer.from('{"event":"charge.success"}');
    const secret = "unit-test-secret";
    const signature = createHmac("sha512", secret).update(body).digest("hex");

    expect(hasValidPaystackSignature(body, signature, secret)).toBe(true);
    expect(hasValidPaystackSignature(body, `${signature.slice(0, -1)}0`, secret)).toBe(false);
    expect(hasValidPaystackSignature(body, undefined, secret)).toBe(false);
  });

  it("generates a request ID with Lagos date and a unique suffix", () => {
    const requestId = generateVtpassRequestId(new Date("2026-12-29T19:00:00.000Z"));

    expect(requestId).toMatch(/^\d{12}[a-f\d]{12}$/);
    expect(requestId.startsWith("2026122920")).toBe(true);
  });
});
