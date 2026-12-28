import { z } from "zod";

export const analyticsParamsSchema = z.object({
  workspaceId: z.string().uuid("A valid workspace ID is required."),
});

export const residentAnalyticsQuerySchema = z.object({
  cycleId: z.string().uuid("A valid cycle ID is required.").optional(),
});
