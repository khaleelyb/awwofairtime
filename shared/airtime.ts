import { z } from "zod";

export const networks = {
  mtn: "MTN",
  airtel: "Airtel",
  glo: "Glo",
  etisalat: "9mobile",
} as const;

export const airtimeOrderSchema = z.object({
  network: z.enum(["mtn", "airtel", "glo", "etisalat"]),
  phone: z.string().regex(/^0[789]\d{9}$/, "Enter an 11-digit Nigerian mobile number."),
  amountNgn: z.number().int().min(50).max(50000),
  email: z.string().email().max(254),
});

export type AirtimeOrderInput = z.infer<typeof airtimeOrderSchema>;
