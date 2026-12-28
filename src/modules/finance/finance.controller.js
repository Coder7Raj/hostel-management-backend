import { asyncHandler } from "../../utils/async-handler.js";
import {
  correctHistoricalMarketEntry,
  createMarketEntry,
  createMoneyAdjustment,
  createMoneyTransaction,
  getMarketEntries,
  getMoneyLedger,
  updateMarketEntry,
} from "./finance.service.js";
import {
  cycleParamSchema,
  historicalMarketEntryCorrectionSchema,
  marketEntrySchema,
  moneyAdjustmentSchema,
  moneyTransactionSchema,
  updateMarketEntrySchema,
} from "./finance.validation.js";

export const createMarketEntryController = asyncHandler(async (req, res) => {
  const { cycleId } = cycleParamSchema.parse(req.params);
  const data = marketEntrySchema.parse(req.body);

  const entry = await createMarketEntry({
    workspaceId: req.workspaceId,
    cycleId,
    actorUserId: req.user.id,
    actorMembershipId: req.membership.id,
    data,
  });

  res.status(201).json({
    success: true,
    message: "Market entry created successfully.",
    data: entry,
  });
});

export const getMarketEntriesController = asyncHandler(async (req, res) => {
  const { cycleId } = cycleParamSchema.parse(req.params);

  const result = await getMarketEntries({
    workspaceId: req.workspaceId,
    cycleId,
  });

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const createMoneyTransactionController = asyncHandler(
  async (req, res) => {
    const { cycleId } = cycleParamSchema.parse(req.params);
    const data = moneyTransactionSchema.parse(req.body);

    const transaction = await createMoneyTransaction({
      workspaceId: req.workspaceId,
      cycleId,
      actorUserId: req.user.id,
      actorMembershipId: req.membership.id,
      data,
    });

    res.status(201).json({
      success: true,
      message: "Money transaction recorded successfully.",
      data: transaction,
    });
  },
);

export const getMoneyLedgerController = asyncHandler(async (req, res) => {
  const { cycleId } = cycleParamSchema.parse(req.params);

  const result = await getMoneyLedger({
    workspaceId: req.workspaceId,
    cycleId,
  });

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const createMoneyAdjustmentController = asyncHandler(
  async (req, res) => {
    const { cycleId } = cycleParamSchema.parse(req.params);
    const data = moneyAdjustmentSchema.parse(req.body);

    const result = await createMoneyAdjustment({
      workspaceId: req.workspaceId,
      cycleId,
      transactionId: req.params.transactionId,
      actorUserId: req.user.id,
      actorMembershipId: req.membership.id,
      data,
    });

    res.status(201).json({
      success: true,
      message:
        "Money adjustment recorded. The original transaction was preserved.",
      data: result,
    });
  },
);

export const updateMarketEntryController = asyncHandler(async (req, res) => {
  const { cycleId } = cycleParamSchema.parse(req.params);
  const data = updateMarketEntrySchema.parse(req.body);

  const entry = await updateMarketEntry({
    workspaceId: req.workspaceId,
    cycleId,
    entryId: req.params.entryId,
    actorUserId: req.user.id,
    actorMembershipId: req.membership.id,
    data,
  });

  res.status(200).json({
    success: true,
    message: "Market entry updated successfully.",
    data: entry,
  });
});

export const correctHistoricalMarketEntryController = asyncHandler(
  async (req, res) => {
    const { cycleId } = cycleParamSchema.parse(req.params);

    const data = historicalMarketEntryCorrectionSchema.parse(req.body);

    const result = await correctHistoricalMarketEntry({
      workspaceId: req.workspaceId,
      cycleId,
      entryId: req.params.entryId,
      actorUserId: req.user.id,
      actorMembershipId: req.membership.id,
      data,
    });

    res.status(200).json({
      success: true,
      message:
        "Historical market entry corrected successfully. Original record preserved.",
      data: result,
    });
  },
);
