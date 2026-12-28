import { prisma } from "../database/prisma.js";
import { HttpError } from "../utils/http-error.js";

function parseDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(
      400,
      "A valid operation date in YYYY-MM-DD format is required.",
    );
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new HttpError(400, "Invalid operation date.");
  }

  return date;
}

function getDateRange(date) {
  const start = parseDate(date.toISOString().slice(0, 10));
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

  return { start, end };
}

async function getOperationDate(req, tx, managerType) {
  // Meal-plan correction: /:cycleId/:date/corrections
  if (req.params.date) {
    return parseDate(req.params.date);
  }

  // Existing market entry correction.
  if (managerType === "MEAL_MANAGER" && req.params.entryId) {
    const entry = await tx.marketEntry.findFirst({
      where: {
        id: req.params.entryId,
        workspaceId: req.workspaceId,
        cycleId: req.params.cycleId,
      },
      select: { purchaseDate: true },
    });

    if (!entry) {
      throw new HttpError(404, "Market entry not found.");
    }

    return entry.purchaseDate;
  }

  // Existing expense correction.
  if (managerType === "MEAL_MANAGER" && req.params.expenseId) {
    const expense = await tx.expense.findFirst({
      where: {
        id: req.params.expenseId,
        workspaceId: req.workspaceId,
        cycleId: req.params.cycleId,
      },
      select: { expenseDate: true },
    });

    if (!expense) {
      throw new HttpError(404, "Expense not found.");
    }

    return expense.expenseDate;
  }

  // Existing rice transaction correction.
  if (managerType === "RICE_MANAGER" && req.params.transactionId) {
    const transaction = await tx.riceTransaction.findFirst({
      where: {
        id: req.params.transactionId,
        workspaceId: req.workspaceId,
        cycleId: req.params.cycleId,
      },
      select: { transactionDate: true },
    });

    if (!transaction) {
      throw new HttpError(404, "Rice transaction not found.");
    }

    return transaction.transactionDate;
  }

  throw new HttpError(400, "Unable to determine the original operation date.");
}

export function requireCycleManagerAccess(managerType) {
  return async function cycleManagerAccess(req, res, next) {
    try {
      const { workspaceId, membership } = req;
      const cycleId = req.params.cycleId || req.body?.cycleId;

      if (!workspaceId || !membership?.id || !cycleId) {
        throw new HttpError(
          403,
          "Workspace membership and cycle are required.",
        );
      }

      const cycle = await prisma.monthlyCycle.findFirst({
        where: {
          id: cycleId,
          workspaceId,
        },
      });

      if (!cycle) {
        throw new HttpError(404, "Monthly cycle not found.");
      }

      if (cycle.status !== "REOPENED") {
        throw new HttpError(
          409,
          "Historical corrections are only allowed while the cycle is REOPENED.",
        );
      }

      const operationDate = await getOperationDate(req, prisma, managerType);

      const { start, end } = getDateRange(operationDate);

      // MonthlyCycle uses a half-open interval:
      // startsAt <= operation date < endsAt.
      if (start < cycle.startsAt || start >= cycle.endsAt) {
        throw new HttpError(
          400,
          "The original operation date is outside this monthly cycle.",
        );
      }

      // An assignment must overlap the operation's calendar day.
      const assignment = await prisma.managerAssignment.findFirst({
        where: {
          workspaceId,
          membershipId: membership.id,
          managerType,
          effectiveFrom: { lt: end },
          OR: [{ effectiveTo: null }, { effectiveTo: { gt: start } }],
        },
        select: {
          id: true,
          managerType: true,
          effectiveFrom: true,
          effectiveTo: true,
        },
      });

      if (!assignment) {
        throw new HttpError(
          403,
          `You were not assigned as ${managerType
            .replaceAll("_", " ")
            .toLowerCase()} on the original operation date.`,
        );
      }

      req.monthlyCycle = cycle;
      req.managerAssignment = assignment;
      req.managerType = managerType;
      req.operationDate = operationDate;
      req.isHistoricalCorrection = true;

      next();
    } catch (error) {
      next(error);
    }
  };
}
