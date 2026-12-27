import { z } from "zod";

export const createCycleSchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});

export const cycleIdSchema = z.object({
  cycleId: z.string().uuid(),
});

export const reopenCycleSchema = z.object({
  reason: z.string().trim().min(5).max(1000),
});
