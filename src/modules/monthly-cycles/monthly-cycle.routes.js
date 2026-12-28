import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  closeCycleController,
  createCycleController,
  financialSummaryController,
  getCycleController,
  listCyclesController,
  openCycleController,
  readyCycleController,
  reopenCycleController,
} from "./monthly-cycle.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);
router.use(requireRole("MAIN_ADMIN"));

router.post("/", createCycleController);
router.get("/", listCyclesController);
router.get("/:cycleId/financial-summary", financialSummaryController);
router.get("/:cycleId", getCycleController);

router.post("/:cycleId/open", openCycleController);
router.post("/:cycleId/ready-for-review", readyCycleController);
router.post("/:cycleId/close", closeCycleController);
router.post("/:cycleId/reopen", reopenCycleController);

export default router;
