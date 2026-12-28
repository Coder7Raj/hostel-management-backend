import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireCycleManagerAccess } from "../../middleware/require-cycle-manager-access.js";
import { requireManagerAssignment } from "../../middleware/require-manager-assignment.js";
import { requireOpenCycle } from "../../middleware/require-open-cycle.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  createRiceAdjustmentController,
  createRiceConsumptionController,
  createRiceDepositController,
  getRiceOverviewController,
} from "./rice.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);

// All workspace members can view rice accounts and transaction history.
router.get("/:cycleId", getRiceOverviewController);

// Rice Manager only: all write operations require an active assignment.
router.post(
  "/:cycleId/deposits",
  requireRole("RICE_MANAGER"),
  requireManagerAssignment("RICE_MANAGER"),
  requireOpenCycle,
  createRiceDepositController,
);

router.post(
  "/:cycleId/consumptions",
  requireRole("RICE_MANAGER"),
  requireManagerAssignment("RICE_MANAGER"),
  requireOpenCycle,
  createRiceConsumptionController,
);

router.post(
  "/:cycleId/transactions/:transactionId/adjustments",
  requireRole("RICE_MANAGER"),
  requireManagerAssignment("RICE_MANAGER"),
  requireOpenCycle,
  createRiceAdjustmentController,
);

router.post(
  "/:cycleId/transactions/:transactionId/historical-corrections",
  requireRole("RICE_MANAGER"),
  requireCycleManagerAccess("RICE_MANAGER"),
  createRiceAdjustmentController,
);

// router.post(
//   "/:cycleId/residents/:membershipId/status",
//   requireRole("RICE_MANAGER"),
//   requireManagerAssignment("RICE_MANAGER"),
//   requireOpenCycle,
//   updateResidentRiceStatusController,
// );

export default router;
