import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  expenseReportController,
  marketReportController,
  mealReportController,
  monthlyOverviewController,
  residentStatementController,
  riceReportController,
  settlementReportController,
} from "./reports.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);

// Main Admin only
router.get(
  "/:cycleId/overview",
  requireRole("MAIN_ADMIN"),
  monthlyOverviewController,
);

// All workspace roles can view resident account statements.
router.get(
  "/:cycleId/residents/:membershipId/statement",
  requireRole("MAIN_ADMIN", "MEAL_MANAGER", "RICE_MANAGER", "RESIDENT"),
  residentStatementController,
);

// Meal reports
router.get(
  "/:cycleId/meals",
  requireRole("MAIN_ADMIN", "MEAL_MANAGER", "RESIDENT"),
  mealReportController,
);

// Market reports
router.get(
  "/:cycleId/market",
  requireRole("MAIN_ADMIN", "MEAL_MANAGER", "RESIDENT"),
  marketReportController,
);

// Extra expense reports
router.get(
  "/:cycleId/expenses",
  requireRole("MAIN_ADMIN", "MEAL_MANAGER", "RESIDENT"),
  expenseReportController,
);

// Rice reports
router.get(
  "/:cycleId/rice",
  requireRole("MAIN_ADMIN", "RICE_MANAGER", "RESIDENT"),
  riceReportController,
);

// Settlement reports
router.get(
  "/:cycleId/settlements",
  requireRole("MAIN_ADMIN"),
  settlementReportController,
);

export default router;
