import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  assignManagerController,
  cancelScheduledManagerAssignmentController,
  getCurrentManagersController,
  listManagerAssignmentsController,
  updateScheduledManagerAssignmentController,
} from "./manager-assignment.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);

router.get("/current", getCurrentManagersController);

// Only Main Admin can manage assignments or view assignment history.
router.use(requireRole("MAIN_ADMIN"));

router.post("/", assignManagerController);
router.get("/", listManagerAssignmentsController);

router.patch("/:assignmentId", updateScheduledManagerAssignmentController);

router.post(
  "/:assignmentId/cancel",
  cancelScheduledManagerAssignmentController,
);

export default router;
