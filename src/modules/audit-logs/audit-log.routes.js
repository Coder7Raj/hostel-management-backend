import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import { getAuditLogsController } from "./audit-log.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);
router.use(requireRole("MAIN_ADMIN"));

router.get("/", getAuditLogsController);

export default router;
