import { z } from "zod";

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional(),
});

export const updateRiceSettingsSchema = z.object({
  riceLowThresholdBowls: z
    .string()
    .regex(
      /^\d{1,6}(\.\d{1,2})?$/,
      "Rice threshold must be a valid number with up to 2 decimal places.",
    )
    .refine(
      (value) => Number.isFinite(Number(value)) && Number(value) >= 0,
      "Rice threshold cannot be negative.",
    ),
});
