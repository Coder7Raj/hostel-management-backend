import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";
import { exportReport } from "./report-export.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);

// GET /:cycleId/export/:reportType?format=pdf
router.get("/:cycleId/export/:reportType", exportReport);

export default router;
