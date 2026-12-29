import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

type PaystackPayment = {
  status?: string;
  reference?: string;
  amount?: number;
  currency?: string;
};

export function isPaymentVerifiedForOrder(
  payment: PaystackPayment,
  reference: string,
  amountNgn: number,
): boolean {
  return (
    payment.status === "success" &&
    payment.reference === reference &&
    payment.amount === amountNgn * 100 &&
    payment.currency === "NGN"
  );
}

export function hasValidPaystackSignature(
  body: Buffer,
  signature: string | undefined,
  secretKey: string,
): boolean {
  if (!signature || !/^[a-f\d]{128}$/i.test(signature)) {
    return false;
  }

  const expected = createHmac("sha512", secretKey).update(body).digest();
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function generateVtpassRequestId(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const value = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const timestamp = `${value.year}${value.month}${value.day}${value.hour}${value.minute}`;
  return `${timestamp}${randomUUID().replaceAll("-", "").slice(0, 12)}`;
}
