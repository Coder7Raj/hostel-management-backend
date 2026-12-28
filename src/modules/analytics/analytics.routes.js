import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import { dashboardOverviewController } from "./analytics.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);

router.get("/overview", requireRole("MAIN_ADMIN"), dashboardOverviewController);

export default router;
