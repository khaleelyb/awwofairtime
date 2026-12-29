import { describe, expect, it } from "vitest";
import { airtimeOrderSchema } from "../shared/airtime";

describe("airtime order input", () => {
  const validOrder = {
    network: "mtn",
    phone: "08012345678",
    amountNgn: 500,
    email: "customer@example.com",
  };

  it("accepts a valid Nigerian airtime order", () => {
    expect(airtimeOrderSchema.safeParse(validOrder).success).toBe(true);
  });

  it("rejects amounts outside the configured bounds", () => {
    expect(airtimeOrderSchema.safeParse({ ...validOrder, amountNgn: 49 }).success).toBe(false);
    expect(airtimeOrderSchema.safeParse({ ...validOrder, amountNgn: 50001 }).success).toBe(false);
  });

  it("rejects malformed Nigerian phone numbers and emails", () => {
    expect(airtimeOrderSchema.safeParse({ ...validOrder, phone: "123" }).success).toBe(false);
    expect(airtimeOrderSchema.safeParse({ ...validOrder, email: "not-an-email" }).success).toBe(false);
  });
});
