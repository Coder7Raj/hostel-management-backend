import { z } from "zod";

export const updateMembershipSchema = z
  .object({
    status: z.enum(["ACTIVE", "INACTIVE", "LEFT"]).optional(),
    officialJoiningDate: z.coerce.date().optional(),
    firstMealDate: z.coerce.date().optional(),
    officialLeavingDate: z.coerce.date().optional(),
    lastMealDate: z.coerce.date().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });

export const rejectMembershipSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});
