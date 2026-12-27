import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import { create, details, list } from "./workspace.controller.js";

const router = Router();

router.use(authenticate);

router.post("/", create);
router.get("/", list);

// Workspace-specific routes must verify membership.
router.get("/:workspaceId", requireWorkspace, details);

export default router;
