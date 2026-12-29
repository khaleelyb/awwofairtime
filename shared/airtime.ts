import { z } from "zod";

export const categories = {
  airtime: { mtn: "MTN", airtel: "Airtel", glo: "Glo", etisalat: "9mobile" },
  data: { "mtn-data": "MTN data", "airtel-data": "Airtel data", "glo-data": "Glo data", "etisalat-data": "9mobile data" },
  tv: { dstv: "DStv", gotv: "GOtv", startimes: "StarTimes" },
  electricity: { "kano-electric": "Kano (KEDCO)", "abuja-electric": "Abuja", "kaduna-electric": "Kaduna", "ikeja-electric": "Ikeja", "eko-electric": "Eko", "ibadan-electric": "Ibadan", "enugu-electric": "Enugu", "portharcourt-electric": "Port Harcourt", "jos-electric": "Jos" },
} as const;

export type Category = keyof typeof categories;
export const services: Record<string, string> = Object.assign({}, ...Object.values(categories));
export const categoryOf = (id: string) =>
  (Object.keys(categories) as Category[]).find((c) => id in categories[c]);

// "network" holds the VTpass serviceID for every category.
export const airtimeOrderSchema = z
  .object({
    network: z.string().refine((id) => Object.hasOwn(services, id), "Choose a service."),
    phone: z.string().regex(/^0[789]\d{9}$/, "Enter an 11-digit Nigerian mobile number."),
    amountNgn: z.number().int().min(50, "Choose an amount or plan.").max(200000),
    email: z.string().email().max(254),
    account: z.string().regex(/^\d{10,13}$/, "Check the smartcard or meter number.").optional(),
    variation: z.string().max(80).optional(),
  })
  .superRefine((o, ctx) => {
    const c = categoryOf(o.network);
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (c === "airtime" && o.amountNgn > 50000) fail("Airtime limit is ₦50,000.");
    if (c === "electricity" && o.amountNgn < 500) fail("Minimum electricity payment is ₦500.");
    if (c !== "airtime" && !o.variation) fail("Choose a plan or meter type.");
    if ((c === "tv" || c === "electricity") && !o.account) fail("Enter the smartcard or meter number.");
  });

export type AirtimeOrderInput = z.infer<typeof airtimeOrderSchema>;
