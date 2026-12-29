import { z } from "zod";

export const analyticsParamsSchema = z.object({
  workspaceId: z.string().uuid("A valid workspace ID is required."),
});

export const residentAnalyticsQuerySchema = z.object({
  cycleId: z.string().uuid("A valid cycle ID is required.").optional(),
});

export const financialAnalyticsQuerySchema = z.object({
  cycleId: z.string().uuid("A valid cycle ID is required.").optional(),
  months: z.coerce.number().int().min(1).max(12).default(6),
});

export const mealAnalyticsQuerySchema = z.object({
  cycleId: z.string().uuid("A valid cycle ID is required.").optional(),
});

export const riceAnalyticsQuerySchema = z.object({
  cycleId: z.string().uuid("A valid cycle ID is required.").optional(),
});

export const settlementAnalyticsQuerySchema = z.object({
  cycleId: z.string().uuid("A valid cycle ID is required.").optional(),
  months: z.coerce.number().int().min(1).max(12).default(6),
});
