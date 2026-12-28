import { z } from "zod";

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format.");

const positiveDecimalSchema = z
  .string()
  .regex(/^\d{1,10}(\.\d{1,3})?$/, "Enter a valid positive number.")
  .refine((value) => Number(value) > 0, "Value must be greater than zero.");

const bowlSchema = z
  .string()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter a valid bowl quantity.")
  .refine(
    (value) => Number(value) > 0,
    "Bowl quantity must be greater than zero.",
  )
  .refine(
    (value) => Number(value) * 2 === Math.round(Number(value) * 2),
    "Rice quantity must use half-bowl increments.",
  );

const signedBowlSchema = z
  .string()
  .regex(/^-?\d{1,10}(\.\d{1,2})?$/, "Enter a valid signed bowl quantity.")
  .refine(
    (value) => Number(value) * 2 === Math.round(Number(value) * 2),
    "Rice quantity must use half-bowl increments.",
  );

export const cycleParamSchema = z.object({
  cycleId: z.string().uuid(),
});

export const depositSchema = z.object({
  membershipId: z.string().uuid(),
  depositKg: positiveDecimalSchema,
  transactionDate: dateSchema,
  description: z.string().trim().max(500).optional(),
});

export const consumptionSchema = z.object({
  membershipId: z.string().uuid(),
  session: z.enum(["BREAKFAST", "LUNCH", "DINNER"]),
  actualBowls: bowlSchema,
  transactionDate: dateSchema,
  reason: z.string().trim().min(3).max(500).optional(),
  description: z.string().trim().max(500).optional(),
});

export const adjustmentSchema = z.object({
  correctedSignedBowls: signedBowlSchema,
  reason: z.string().trim().min(5).max(500),
});

// export const riceStatusSchema = z.object({
//   status: z.enum(["SUFFICIENT", "LOW", "OWED"]),
//   transactionDate: dateSchema,
//   description: z.string().trim().max(500).optional(),
// });
