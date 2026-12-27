import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  acceptInvitationController,
  createInvitationController,
  disableInvitationController,
  listInvitationsController,
} from "./invitation.controller.js";

const router = Router();

// Accepting an invitation requires login, but not existing workspace membership.
router.post("/accept", authenticate, acceptInvitationController);

// Workspace invitation administration.
const workspaceInvitationRouter = Router({ mergeParams: true });

workspaceInvitationRouter.use(authenticate);
workspaceInvitationRouter.use(requireWorkspace);
workspaceInvitationRouter.use(requireRole("MAIN_ADMIN"));

workspaceInvitationRouter.post("/", createInvitationController);
workspaceInvitationRouter.get("/", listInvitationsController);
workspaceInvitationRouter.patch(
  "/:invitationId/disable",
  disableInvitationController,
);

export { workspaceInvitationRouter };
export default router;
