import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  approveMembershipController,
  listMembersController,
  rejectMembershipController,
  updateMembershipController,
} from "./membership.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);
router.use(requireRole("MAIN_ADMIN"));

router.get("/", listMembersController);

router.patch("/:membershipId", updateMembershipController);

router.post("/:membershipId/approve", approveMembershipController);

router.post("/:membershipId/reject", rejectMembershipController);

export default router;
