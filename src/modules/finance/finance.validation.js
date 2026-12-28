import { z } from "zod";

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format.");

const amountSchema = z
  .string()
  .regex(
    /^\d{1,12}(\.\d{1,2})?$/,
    "Amount must be a positive number with up to 2 decimal places.",
  )
  .refine(
    (value) =>
      value
        .replace(".", "")
        .split("")
        .some((digit) => digit !== "0"),
    {
      message: "Amount must be greater than zero.",
    },
  );

export const marketEntrySchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  amount: amountSchema,
  purchaseDate: dateSchema,
  receiptFileId: z.string().uuid().optional(),
});

export const moneyTransactionSchema = z.object({
  membershipId: z.string().uuid(),
  type: z.enum(["DEPOSIT", "WITHDRAWAL"]),
  amount: amountSchema,
  transactionDate: dateSchema,
  description: z.string().trim().max(1000).optional(),
  proofFileId: z.string().uuid().optional(),
});

export const moneyAdjustmentSchema = z.object({
  signedAmount: z
    .string()
    .regex(
      /^-?\d{1,12}(\.\d{1,2})?$/,
      "Adjustment must be a signed amount with up to 2 decimal places.",
    )
    .refine(
      (value) =>
        value
          .replace("-", "")
          .replace(".", "")
          .split("")
          .some((digit) => digit !== "0"),
      "Adjustment amount cannot be zero.",
    ),
  transactionDate: dateSchema,
  reason: z.string().trim().min(5).max(1000),
});

export const cycleParamSchema = z.object({
  cycleId: z.string().uuid(),
});

export const updateMarketEntrySchema = z
  .object({
    title: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    amount: amountSchema.optional(),
    purchaseDate: dateSchema.optional(),
    receiptFileId: z.string().uuid().nullable().optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "Provide at least one field to update.",
  );

export const historicalMarketEntryCorrectionSchema = z
  .object({
    title: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    amount: amountSchema.optional(),
    purchaseDate: dateSchema.optional(),
    receiptFileId: z.string().uuid().nullable().optional(),
    reason: z.string().trim().min(5).max(1000),
  })
  .refine(
    (data) => Object.keys(data).some((key) => key !== "reason"),
    "Provide at least one market entry field to correct.",
  );
