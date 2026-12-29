import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  dashboardOverviewController,
  financialAnalyticsController,
  mealAnalyticsController,
  residentAnalyticsController,
  riceAnalyticsController,
  settlementAnalyticsController,
} from "./analytics.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);

router.get("/overview", requireRole("MAIN_ADMIN"), dashboardOverviewController);
router.get(
  "/residents",
  requireRole("MAIN_ADMIN"),
  residentAnalyticsController,
);

router.get(
  "/financial",
  requireRole("MAIN_ADMIN"),
  financialAnalyticsController,
);

router.get("/meals", requireRole("MAIN_ADMIN"), mealAnalyticsController);

router.get("/rice", requireRole("MAIN_ADMIN"), riceAnalyticsController);
router.get(
  "/settlements",
  requireRole("MAIN_ADMIN"),
  settlementAnalyticsController,
);

export default router;
