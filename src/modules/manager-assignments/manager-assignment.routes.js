import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import { requireManagerAssignment } from "../../middleware/require-manager-assignment.js";
import {
  assignManagerController,
  getCurrentManagersController,
  listManagerAssignmentsController,
} from "./manager-assignment.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);

router.get("/current", getCurrentManagersController);

// Only Main Admin can manage assignments or view assignment history.
router.use(requireRole("MAIN_ADMIN"));

router.post("/", assignManagerController);
router.get("/", listManagerAssignmentsController);

router.use(requireManagerAssignment("MEAL_MANAGER"));

router.use(requireManagerAssignment("RICE_MANAGER"));

export default router;
