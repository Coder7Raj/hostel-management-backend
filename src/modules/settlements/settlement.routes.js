import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  configureResidentSettlementController,
  confirmResidentSettlementController,
  listResidentSettlementsController,
  prepareResidentSettlementController,
} from "./settlement.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);
router.use(requireRole("MAIN_ADMIN"));

router.get("/:cycleId", listResidentSettlementsController);

router.post("/:cycleId/prepare", prepareResidentSettlementController);

router.post(
  "/:cycleId/:settlementId/configure",
  configureResidentSettlementController,
);

router.post(
  "/:cycleId/:settlementId/confirm",
  confirmResidentSettlementController,
);

export default router;
