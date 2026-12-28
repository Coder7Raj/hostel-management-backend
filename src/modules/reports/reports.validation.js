import { z } from "zod";

const uuidSchema = z.string().uuid("A valid UUID is required.");

export const cycleReportParamsSchema = z.object({
  cycleId: uuidSchema,
});

export const residentStatementParamsSchema = z.object({
  cycleId: uuidSchema,
  membershipId: uuidSchema,
});

export const reportQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: "The from date must be before or equal to the to date.",
  });
