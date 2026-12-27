import { z } from "zod";

const categories = [
  "FULL_PLAN_1",
  "FULL_PLAN_2",
  "HALF_PLAN_1",
  "HALF_PLAN_2",
  "OFF",
];

const mealPlanSchema = z.object({
  membershipId: z.string().uuid(),
  category: z.enum(categories),
});

export const bulkMealPlanSchema = z
  .object({
    plans: z.array(mealPlanSchema).min(1).max(200),
    correctionReason: z.string().trim().min(5).max(1000).optional(),
  })
  .superRefine((data, ctx) => {
    const ids = data.plans.map((plan) => plan.membershipId);

    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({
        code: "custom",
        message: "Duplicate membership IDs are not allowed.",
        path: ["plans"],
      });
    }
  });

export const dateParamSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format."),
});

export const cycleParamSchema = z.object({
  cycleId: z.string().uuid(),
});
