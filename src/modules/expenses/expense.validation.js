import { z } from "zod";

const amountSchema = z
  .string()
  .regex(
    /^\d{1,12}(\.\d{1,2})?$/,
    "Amount must be positive and have up to 2 decimal places.",
  )
  .refine(
    (value) =>
      value
        .replace(".", "")
        .split("")
        .some((digit) => digit !== "0"),
    "Amount must be greater than zero.",
  );

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format.");

export const createExpenseSchema = z.object({
  category: z.enum(["AUNTY", "WOOD", "DETERGENT", "OTHER"]),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  totalAmount: amountSchema,
  expenseDate: dateSchema,
  receiptFileId: z.string().uuid().optional(),
});

export const cycleParamSchema = z.object({
  cycleId: z.string().uuid(),
});
