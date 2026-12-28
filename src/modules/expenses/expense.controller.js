import { asyncHandler } from "../../utils/async-handler.js";
import {
  correctHistoricalExpense,
  createExpense,
  getExpenses,
} from "./expense.service.js";
import { createExpenseSchema, cycleParamSchema } from "./expense.validation.js";

export const createExpenseController = asyncHandler(async (req, res) => {
  const { cycleId } = cycleParamSchema.parse(req.params);
  const data = createExpenseSchema.parse(req.body);

  const expense = await createExpense({
    workspaceId: req.workspaceId,
    cycleId,
    actorUserId: req.user.id,
    actorMembershipId: req.membership.id,
    data,
  });

  res.status(201).json({
    success: true,
    message: "Expense created and allocated successfully.",
    data: expense,
  });
});

export const getExpensesController = asyncHandler(async (req, res) => {
  const { cycleId } = cycleParamSchema.parse(req.params);

  const result = await getExpenses({
    workspaceId: req.workspaceId,
    cycleId,
  });

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const correctHistoricalExpenseController = asyncHandler(
  async (req, res) => {
    const { cycleId } = cycleParamSchema.parse(req.params);

    const data = historicalExpenseCorrectionSchema.parse(req.body);

    const result = await correctHistoricalExpense({
      workspaceId: req.workspaceId,
      cycleId,
      expenseId: req.params.expenseId,
      actorUserId: req.user.id,
      actorMembershipId: req.membership.id,
      data,
    });

    res.status(200).json({
      success: true,
      message:
        "Historical expense corrected successfully. Original expense and ledger history preserved.",
      data: result,
    });
  },
);
