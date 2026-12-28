import { z } from "zod";

const positiveAmount = z
  .string()
  .regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter a valid positive amount.")
  .refine((value) => Number(value) > 0, "Amount must be greater than zero.");

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format.");

export const cycleParamSchema = z.object({
  cycleId: z.string().uuid(),
});

export const prepareSettlementSchema = z.object({
  membershipId: z.string().uuid(),
});

const nonNegativeBowlAmount = z
  .string()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter a valid bowl quantity.")
  .refine(
    (value) => Number(value) * 2 === Math.round(Number(value) * 2),
    "Rice quantity must use half-bowl increments.",
  );

export const configureSettlementSchema = z
  .object({
    riceMethod: z.enum(["PHYSICAL", "CASH"]),
    riceSettledBowls: nonNegativeBowlAmount.optional(),
    ricePricePerKg: positiveAmount.optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.riceMethod === "PHYSICAL" && data.riceSettledBowls === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["riceSettledBowls"],
        message: "Enter the actual bowls physically settled.",
      });
    }

    if (data.riceMethod === "CASH" && !data.ricePricePerKg) {
      ctx.addIssue({
        code: "custom",
        path: ["ricePricePerKg"],
        message: "Rice price per kg is required for cash settlement.",
      });
    }
  });

export const confirmSettlementSchema = z.object({
  transactionDate: dateSchema,
  notes: z.string().trim().max(1000).optional(),
  proofFileId: z.string().uuid().optional(),
});
