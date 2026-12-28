import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  create,
  details,
  list,
  updateRiceSettings,
} from "./workspace.controller.js";

const router = Router();

router.use(authenticate);

router.post("/", create);
router.get("/", list);

// Workspace-specific routes must verify membership.
router.get("/:workspaceId", requireWorkspace, details);

// Only Main Admin can change workspace rice settings.
router.patch(
  "/:workspaceId/settings/rice",
  requireWorkspace,
  requireRole("MAIN_ADMIN"),
  updateRiceSettings,
);

export default router;
