import { z } from "zod";

export const createManagerAssignmentSchema = z.object({
  membershipId: z.string().uuid(),
  managerType: z.enum(["MEAL_MANAGER", "RICE_MANAGER"]),
  effectiveFrom: z.coerce.date(),
});

export const updateManagerAssignmentSchema = z.object({
  membershipId: z.string().uuid(),
  effectiveFrom: z.coerce.date(),
});

export const cancelManagerAssignmentSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});

export const managerAssignmentIdSchema = z.object({
  assignmentId: z.string().uuid(),
});

export const managerAssignmentQuerySchema = z.object({
  managerType: z.enum(["MEAL_MANAGER", "RICE_MANAGER"]).optional(),
});
