import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireManagerAssignment } from "../../middleware/require-manager-assignment.js";
import { requireOpenCycle } from "../../middleware/require-open-cycle.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  createExpenseController,
  getExpensesController,
} from "./expense.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);

// All active workspace members can see expenses and their allocations.
router.get("/:cycleId", getExpensesController);

// Only the assigned Meal Manager can create expenses.
router.post(
  "/:cycleId",
  requireRole("MEAL_MANAGER"),
  requireManagerAssignment("MEAL_MANAGER"),
  requireOpenCycle,
  createExpenseController,
);

export default router;
