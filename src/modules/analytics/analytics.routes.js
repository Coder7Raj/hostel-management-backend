import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  dashboardOverviewController,
  residentAnalyticsController,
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

export default router;
