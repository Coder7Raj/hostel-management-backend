import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireManagerAssignment } from "../../middleware/require-manager-assignment.js";
import { requireOpenCycle } from "../../middleware/require-open-cycle.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import { requireCycleManagerAccess } from "../../middleware/require-cycle-manager-access.js";
import {
  correctHistoricalMarketEntryController,
  createMarketEntryController,
  createMoneyAdjustmentController,
  createMoneyTransactionController,
  getMarketEntriesController,
  getMoneyLedgerController,
  updateMarketEntryController,
} from "./finance.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);

// Workspace members can view market expenses and the money ledger.
router.get("/:cycleId/market-entries", getMarketEntriesController);
router.get("/:cycleId/money-transactions", getMoneyLedgerController);

// Only the assigned Meal Manager can create financial operations.
router.post(
  "/:cycleId/market-entries",
  requireRole("MEAL_MANAGER"),
  requireManagerAssignment("MEAL_MANAGER"),
  requireOpenCycle,
  createMarketEntryController,
);

router.post(
  "/:cycleId/money-transactions",
  requireRole("MEAL_MANAGER"),
  requireManagerAssignment("MEAL_MANAGER"),
  requireOpenCycle,
  createMoneyTransactionController,
);

router.post(
  "/:cycleId/money-transactions/:transactionId/adjustments",
  requireRole("MEAL_MANAGER"),
  requireManagerAssignment("MEAL_MANAGER"),
  requireOpenCycle,
  createMoneyAdjustmentController,
);

router.patch(
  "/:cycleId/market-entries/:entryId",
  requireRole("MEAL_MANAGER"),
  requireManagerAssignment("MEAL_MANAGER"),
  requireOpenCycle,
  updateMarketEntryController,
);

router.patch(
  "/:cycleId/market-entries/:entryId/historical-corrections",
  requireRole("MEAL_MANAGER"),
  requireCycleManagerAccess("MEAL_MANAGER"),
  correctHistoricalMarketEntryController,
);

export default router;
