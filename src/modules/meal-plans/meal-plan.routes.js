import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireManagerAssignment } from "../../middleware/require-manager-assignment.js";
import { requireOpenCycle } from "../../middleware/require-open-cycle.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  getDailyMealPlansController,
  lockDailyMealPlansController,
  publishDailyMealPlansController,
  reviewDailyMealPlansController,
  saveDailyMealPlansController,
} from "./meal-plan.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);

// Any active workspace member can read the daily meal plan.
router.get("/:cycleId/:date", getDailyMealPlansController);

// Operational writes: assigned Meal Manager only.
router.post(
  "/:cycleId/:date",
  requireRole("MEAL_MANAGER"),
  requireManagerAssignment("MEAL_MANAGER"),
  requireOpenCycle,
  saveDailyMealPlansController,
);

router.post(
  "/:cycleId/:date/review",
  requireRole("MEAL_MANAGER"),
  requireManagerAssignment("MEAL_MANAGER"),
  requireOpenCycle,
  reviewDailyMealPlansController,
);

router.post(
  "/:cycleId/:date/publish",
  requireRole("MEAL_MANAGER"),
  requireManagerAssignment("MEAL_MANAGER"),
  requireOpenCycle,
  publishDailyMealPlansController,
);

// Locking is a Main Admin lifecycle action.
router.post(
  "/:cycleId/:date/lock",
  requireRole("MAIN_ADMIN"),
  lockDailyMealPlansController,
);

export default router;
