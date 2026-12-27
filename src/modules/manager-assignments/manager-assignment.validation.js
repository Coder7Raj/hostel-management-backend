import { z } from "zod";

export const createManagerAssignmentSchema = z.object({
  membershipId: z.string().uuid(),
  managerType: z.enum(["MEAL_MANAGER", "RICE_MANAGER"]),
  effectiveFrom: z.coerce.date(),
});

export const managerAssignmentQuerySchema = z.object({
  managerType: z.enum(["MEAL_MANAGER", "RICE_MANAGER"]).optional(),
});
