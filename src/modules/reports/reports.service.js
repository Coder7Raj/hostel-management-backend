import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";

import {
  fromFdeUnits,
  fromPaisa,
  fromRateUnits,
  fromRiceUnits,
  getDhakaDateKey,
  roundDivide,
  toFdeUnits,
  toPaisa,
  toRiceUnits,
} from "../monthly-cycles/monthly-financial.utils.js";

const RICE_CASH_PREFIX = "RICE_CASH_SETTLEMENT:";

function serializeMoney(value) {
  return fromPaisa(toPaisa(value));
}

function serializeRice(value) {
  return fromRiceUnits(toRiceUnits(value));
}

function serializeFde(value) {
  return fromFdeUnits(toFdeUnits(value));
}

async function getCycle(workspaceId, cycleId) {
  const cycle = await prisma.monthlyCycle.findFirst({
    where: {
      id: cycleId,
      workspaceId,
    },
  });

  if (!cycle) {
    throw new HttpError(404, "Monthly cycle not found.");
  }

  return cycle;
}

async function getMembership(workspaceId, membershipId) {
  const membership = await prisma.membership.findFirst({
    where: {
      id: membershipId,
      workspaceId,
      status: { in: ["ACTIVE", "LEFT"] },
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });

  if (!membership) {
    throw new HttpError(404, "Resident not found in this workspace.");
  }

  return membership;
}

// function applyDateFilter(dateField, query) {
//   const filter = {};

//   if (query.from || query.to) {
//     filter[dateField] = {};

//     if (query.from) filter[dateField].gte = query.from;
//     if (query.to) filter[dateField].lte = query.to;
//   }

//   return filter;
// }

function getEffectiveMarketEntry(entry) {
  const latest = entry.corrections?.[0];

  if (!latest) return entry;

  return {
    ...entry,
    title: latest.title,
    description: latest.description,
    amount: latest.amount,
    purchaseDate: latest.purchaseDate,
    receiptFileId: latest.receiptFileId,
  };
}

function getEffectiveExpense(expense) {
  const latest = expense.corrections?.[0];

  if (!latest) return expense;

  return {
    ...expense,
    category: latest.category,
    title: latest.title,
    description: latest.description,
    totalAmount: latest.totalAmount,
    expenseDate: latest.expenseDate,
    receiptFileId: latest.receiptFileId,
    allocations: latest.allocations,
  };
}

function paginate(items, page, limit) {
  const start = (page - 1) * limit;

  return {
    items: items.slice(start, start + limit),
    pagination: {
      page,
      limit,
      total: items.length,
      totalPages: Math.ceil(items.length / limit),
    },
  };
}

// --------------------------------------------------
// MONTHLY OVERVIEW
// --------------------------------------------------

export async function getMonthlyOverview({ workspaceId, cycleId }) {
  const cycle = await getCycle(workspaceId, cycleId);

  const [
    snapshots,
    marketEntries,
    mealPlans,
    expenses,
    moneyTransactions,
    riceTransactions,
    settlements,
  ] = await Promise.all([
    prisma.monthlyAccountSnapshot.findMany({
      where: { cycleId },
      include: {
        membership: {
          include: {
            user: {
              select: { id: true, name: true, email: true },
            },
          },
        },
      },
      orderBy: { membership: { createdAt: "asc" } },
    }),

    prisma.marketEntry.findMany({
      where: { workspaceId, cycleId },
      include: {
        corrections: {
          orderBy: { revision: "desc" },
          take: 1,
        },
      },
    }),

    prisma.mealPlan.findMany({
      where: { workspaceId, cycleId },
      select: {
        category: true,
        status: true,
        fde: true,
        mealDate: true,
      },
    }),

    prisma.expense.findMany({
      where: { workspaceId, cycleId },
      include: {
        allocations: true,
        corrections: {
          orderBy: { revision: "desc" },
          take: 1,
          include: {
            allocations: true,
          },
        },
      },
    }),

    prisma.moneyTransaction.findMany({
      where: { workspaceId, cycleId },
    }),

    prisma.riceTransaction.findMany({
      where: { workspaceId, cycleId },
    }),

    prisma.residentSettlement.findMany({
      where: { workspaceId, cycleId },
      select: { status: true, moneySettledAmount: true },
    }),
  ]);

  const effectiveMarketEntries = marketEntries.map(getEffectiveMarketEntry);
  const effectiveExpenses = expenses.map(getEffectiveExpense);

  const totalMarketExpense = effectiveMarketEntries.reduce(
    (sum, item) => sum + toPaisa(item.amount),
    0n,
  );

  const totalFde = mealPlans.reduce(
    (sum, item) => sum + toFdeUnits(item.fde),
    0n,
  );

  const totalExtraExpense = effectiveExpenses.reduce(
    (sum, item) => sum + toPaisa(item.totalAmount),
    0n,
  );

  const totalMoneyDeposits = moneyTransactions
    .filter((item) => item.type === "DEPOSIT")
    .reduce((sum, item) => sum + toPaisa(item.signedAmount), 0n);

  const totalMoneyWithdrawals = moneyTransactions
    .filter((item) => item.type === "WITHDRAWAL")
    .reduce((sum, item) => sum + toPaisa(item.signedAmount), 0n);

  const totalRiceDeposited = riceTransactions
    .filter((item) => item.type === "DEPOSIT")
    .reduce((sum, item) => sum + toRiceUnits(item.signedBowls), 0n);

  const totalRiceConsumed = riceTransactions
    .filter((item) => item.type === "CONSUMPTION")
    .reduce((sum, item) => sum + toRiceUnits(item.signedBowls), 0n);

  return {
    cycle: {
      id: cycle.id,
      year: cycle.year,
      month: cycle.month,
      status: cycle.status,
      startsAt: cycle.startsAt,
      endsAt: cycle.endsAt,
      closeVersion: cycle.closeVersion,
    },

    financial: {
      totalMarketExpense: fromPaisa(totalMarketExpense),
      totalExtraExpense: fromPaisa(totalExtraExpense),
      totalFde: fromFdeUnits(totalFde),
      mealRate:
        totalFde > 0n
          ? fromRateUnits(roundDivide(totalMarketExpense * 100n, totalFde))
          : 0,
      totalMoneyDeposits: fromPaisa(totalMoneyDeposits),
      totalMoneyWithdrawals: fromPaisa(totalMoneyWithdrawals),
    },

    meals: {
      totalPlans: mealPlans.length,
      publishedPlans: mealPlans.filter((item) => item.status === "PUBLISHED")
        .length,
      lockedPlans: mealPlans.filter((item) => item.status === "LOCKED").length,
      draftPlans: mealPlans.filter((item) => item.status === "DRAFT").length,
      reviewPlans: mealPlans.filter((item) => item.status === "REVIEW").length,
    },

    rice: {
      totalTransactions: riceTransactions.length,
      depositedBowls: fromRiceUnits(totalRiceDeposited),
      consumedBowls: fromRiceUnits(totalRiceConsumed),
    },

    settlements: {
      total: settlements.length,
      completed: settlements.filter((item) => item.status === "COMPLETED")
        .length,
      pending: settlements.filter((item) => item.status === "PENDING").length,
      inProgress: settlements.filter((item) => item.status === "IN_PROGRESS")
        .length,
    },

    accountSnapshots: snapshots.map((item) => ({
      membershipId: item.membershipId,
      resident: item.membership.user,
      openingMoneyBalance: item.openingMoneyBalance.toString(),
      closingMoneyBalance: item.closingMoneyBalance.toString(),
      openingRiceBowls: item.openingRiceBowls.toString(),
      closingRiceBowls: item.closingRiceBowls.toString(),
      totalFde: item.totalFde.toString(),
      mealRate: item.mealRate.toString(),
      mealCost: item.mealCost.toString(),
    })),
  };
}

// --------------------------------------------------
// RESIDENT ACCOUNT STATEMENT
// --------------------------------------------------

export async function getResidentStatement({
  workspaceId,
  cycleId,
  membershipId,
}) {
  const cycle = await getCycle(workspaceId, cycleId);
  const membership = await getMembership(workspaceId, membershipId);

  const [snapshot, moneyTransactions, riceTransactions] = await Promise.all([
    prisma.monthlyAccountSnapshot.findUnique({
      where: {
        cycleId_membershipId: {
          cycleId,
          membershipId,
        },
      },
    }),

    prisma.moneyTransaction.findMany({
      where: {
        workspaceId,
        cycleId,
        membershipId,
      },
      orderBy: [{ transactionDate: "asc" }, { createdAt: "asc" }],
    }),

    prisma.riceTransaction.findMany({
      where: {
        workspaceId,
        cycleId,
        membershipId,
      },
      orderBy: [{ transactionDate: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  let openingMoney = 0n;
  let openingRice = 0n;

  if (snapshot) {
    openingMoney = toPaisa(snapshot.openingMoneyBalance);
    openingRice = toRiceUnits(snapshot.openingRiceBowls);
  } else {
    const previousSnapshot = await prisma.monthlyAccountSnapshot.findFirst({
      where: {
        membershipId,
        cycle: {
          startsAt: { lt: cycle.startsAt },
        },
      },
      orderBy: {
        cycle: { startsAt: "desc" },
      },
    });

    if (previousSnapshot) {
      openingMoney = toPaisa(previousSnapshot.closingMoneyBalance);
      openingRice = toRiceUnits(previousSnapshot.closingRiceBowls);
    } else {
      const [historicalMoney, historicalRice] = await Promise.all([
        prisma.moneyTransaction.findMany({
          where: {
            workspaceId,
            membershipId,
            cycle: { startsAt: { lt: cycle.startsAt } },
          },
        }),
        prisma.riceTransaction.findMany({
          where: {
            workspaceId,
            membershipId,
            cycle: { startsAt: { lt: cycle.startsAt } },
          },
        }),
      ]);

      openingMoney = historicalMoney
        .filter((item) => !item.description?.startsWith(RICE_CASH_PREFIX))
        .reduce((sum, item) => sum + toPaisa(item.signedAmount), 0n);

      openingRice = historicalRice.reduce(
        (sum, item) => sum + toRiceUnits(item.signedBowls),
        0n,
      );
    }
  }

  const moneyLedger = moneyTransactions.map((item) => ({
    id: item.id,
    type: item.type,
    amount: item.signedAmount.toString(),
    description: item.description,
    transactionDate: item.transactionDate,
    createdAt: item.createdAt,
    isRiceCashSettlement:
      item.description?.startsWith(RICE_CASH_PREFIX) ?? false,
  }));

  const riceLedger = riceTransactions.map((item) => ({
    id: item.id,
    type: item.type,
    signedBowls: item.signedBowls.toString(),
    depositKg: item.depositKg?.toString() ?? null,
    session: item.session,
    plannedBowls: item.plannedBowls?.toString() ?? null,
    actualBowls: item.actualBowls?.toString() ?? null,
    riceStatus: item.riceStatus,
    description: item.description,
    transactionDate: item.transactionDate,
    createdAt: item.createdAt,
  }));

  const moneyMovement = moneyTransactions
    .filter((item) => !item.description?.startsWith(RICE_CASH_PREFIX))
    .reduce((sum, item) => sum + toPaisa(item.signedAmount), 0n);

  const riceMovement = riceTransactions.reduce(
    (sum, item) => sum + toRiceUnits(item.signedBowls),
    0n,
  );

  const closingMoney = openingMoney + moneyMovement;
  const closingRice = openingRice + riceMovement;

  return {
    cycle: {
      id: cycle.id,
      year: cycle.year,
      month: cycle.month,
      status: cycle.status,
    },

    resident: {
      membershipId: membership.id,
      name: membership.user.name,
      email: membership.user.email,
      status: membership.status,
    },

    moneyAccount: {
      openingBalance: fromPaisa(openingMoney),
      totalMovement: fromPaisa(moneyMovement),
      closingBalance: fromPaisa(closingMoney),
      currency: "BDT",
      transactions: moneyLedger,
    },

    riceAccount: {
      openingBalanceBowls: fromRiceUnits(openingRice),
      totalMovementBowls: fromRiceUnits(riceMovement),
      closingBalanceBowls: fromRiceUnits(closingRice),
      transactions: riceLedger,
    },

    snapshot: snapshot
      ? {
          totalFde: snapshot.totalFde.toString(),
          mealRate: snapshot.mealRate.toString(),
          mealCost: snapshot.mealCost.toString(),
          generatedAt: snapshot.generatedAt,
        }
      : null,
  };
}

// --------------------------------------------------
// MEAL REPORT
// --------------------------------------------------

export async function getMealReport({ workspaceId, cycleId }) {
  await getCycle(workspaceId, cycleId);

  const plans = await prisma.mealPlan.findMany({
    where: { workspaceId, cycleId },
    include: {
      membership: {
        include: {
          user: {
            select: { id: true, name: true },
          },
        },
      },
    },
    orderBy: [{ mealDate: "asc" }, { membership: { createdAt: "asc" } }],
  });

  const daily = new Map();
  const residents = new Map();

  for (const plan of plans) {
    const date = getDhakaDateKey(plan.mealDate);

    if (!daily.has(date)) {
      daily.set(date, {
        date,
        totalPlans: 0,
        fullPlans: 0,
        halfPlans: 0,
        offPlans: 0,
        totalFde: 0n,
      });
    }

    const day = daily.get(date);
    day.totalPlans += 1;
    day.totalFde += toFdeUnits(plan.fde);

    if (plan.category.startsWith("FULL")) day.fullPlans += 1;
    else if (plan.category.startsWith("HALF")) day.halfPlans += 1;
    else if (plan.category === "OFF") day.offPlans += 1;

    if (!residents.has(plan.membershipId)) {
      residents.set(plan.membershipId, {
        membershipId: plan.membershipId,
        resident: plan.membership.user,
        totalPlans: 0,
        fullPlans: 0,
        halfPlans: 0,
        offPlans: 0,
        totalFde: 0n,
      });
    }

    const resident = residents.get(plan.membershipId);
    resident.totalPlans += 1;
    resident.totalFde += toFdeUnits(plan.fde);

    if (plan.category.startsWith("FULL")) resident.fullPlans += 1;
    else if (plan.category.startsWith("HALF")) resident.halfPlans += 1;
    else if (plan.category === "OFF") resident.offPlans += 1;
  }

  return {
    summary: {
      totalPlans: plans.length,
      totalFde: fromFdeUnits(
        plans.reduce((sum, item) => sum + toFdeUnits(item.fde), 0n),
      ),
    },

    daily: [...daily.values()].map((item) => ({
      ...item,
      totalFde: fromFdeUnits(item.totalFde),
    })),

    residents: [...residents.values()].map((item) => ({
      ...item,
      totalFde: fromFdeUnits(item.totalFde),
    })),

    records: plans.map((item) => ({
      id: item.id,
      membershipId: item.membershipId,
      resident: item.membership.user,
      mealDate: item.mealDate,
      category: item.category,
      breakfast: item.breakfast,
      lunch: item.lunch,
      dinner: item.dinner,
      fde: item.fde.toString(),
      status: item.status,
    })),
  };
}

// --------------------------------------------------
// MARKET REPORT
// --------------------------------------------------

export async function getMarketReport({ workspaceId, cycleId, query = {} }) {
  await getCycle(workspaceId, cycleId);

  // Fetch all entries because a historical correction can change purchaseDate.
  // Filtering in the database first would use the outdated original date.
  const rawEntries = await prisma.marketEntry.findMany({
    where: {
      workspaceId,
      cycleId,
    },
    include: {
      corrections: {
        orderBy: { revision: "desc" },
        take: 1,
      },
    },
  });

  const from = query.from ? new Date(query.from) : null;
  const to = query.to ? new Date(query.to) : null;

  const entries = rawEntries
    .map(getEffectiveMarketEntry)
    .filter((item) => {
      if (from && item.purchaseDate < from) return false;
      if (to && item.purchaseDate > to) return false;
      return true;
    })
    .sort((a, b) => a.purchaseDate.getTime() - b.purchaseDate.getTime());

  const total = entries.reduce((sum, item) => sum + toPaisa(item.amount), 0n);

  return {
    summary: {
      entryCount: entries.length,
      totalExpense: fromPaisa(total),
      currency: "BDT",
    },

    ...paginate(
      entries.map((item) => ({
        id: item.id,
        title: item.title,
        description: item.description,
        amount: item.amount.toString(),
        purchaseDate: item.purchaseDate,
        receiptFileId: item.receiptFileId,
        createdAt: item.createdAt,
      })),
      query.page ?? 1,
      query.limit ?? 50,
    ),
  };
}

// --------------------------------------------------
// EXTRA EXPENSE REPORT
// --------------------------------------------------

export async function getExpenseReport({ workspaceId, cycleId }) {
  await getCycle(workspaceId, cycleId);

  const rawExpenses = await prisma.expense.findMany({
    where: { workspaceId, cycleId },
    include: {
      allocations: {
        include: {
          membership: {
            include: {
              user: {
                select: { id: true, name: true },
              },
            },
          },
        },
      },
      corrections: {
        orderBy: { revision: "desc" },
        take: 1,
        include: {
          allocations: {
            include: {
              membership: {
                include: {
                  user: {
                    select: { id: true, name: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  const expenses = rawExpenses
    .map(getEffectiveExpense)
    .sort((a, b) => a.expenseDate.getTime() - b.expenseDate.getTime());

  const categoryTotals = new Map();
  let grandTotal = 0n;

  for (const expense of expenses) {
    const amount = toPaisa(expense.totalAmount);
    grandTotal += amount;

    categoryTotals.set(
      expense.category,
      (categoryTotals.get(expense.category) ?? 0n) + amount,
    );
  }

  return {
    summary: {
      expenseCount: expenses.length,
      totalExpense: fromPaisa(grandTotal),
      currency: "BDT",
    },

    categoryTotals: [...categoryTotals.entries()].map(([category, amount]) => ({
      category,
      total: fromPaisa(amount),
    })),

    expenses: expenses.map((expense) => ({
      id: expense.id,
      category: expense.category,
      title: expense.title,
      description: expense.description,
      totalAmount: expense.totalAmount.toString(),
      expenseDate: expense.expenseDate,
      receiptFileId: expense.receiptFileId,

      allocations: expense.allocations.map((allocation) => ({
        membershipId: allocation.membershipId,
        resident: allocation.membership.user,
        amount: allocation.amount.toString(),
        eligibilitySnapshot: allocation.eligibilitySnapshot,
      })),
    })),
  };
}

// --------------------------------------------------
// RICE RECONCILIATION REPORT
// --------------------------------------------------

export async function getRiceReport({ workspaceId, cycleId }) {
  await getCycle(workspaceId, cycleId);

  const transactions = await prisma.riceTransaction.findMany({
    where: { workspaceId, cycleId },
    include: {
      membership: {
        include: {
          user: {
            select: { id: true, name: true },
          },
        },
      },
    },
    orderBy: [{ transactionDate: "asc" }, { createdAt: "asc" }],
  });

  const residents = new Map();

  for (const item of transactions) {
    if (!residents.has(item.membershipId)) {
      residents.set(item.membershipId, {
        membershipId: item.membershipId,
        resident: item.membership.user,
        depositedBowls: 0n,
        consumedBowls: 0n,
        adjustedBowls: 0n,
        settledBowls: 0n,
        netMovement: 0n,
      });
    }

    const row = residents.get(item.membershipId);
    const amount = toRiceUnits(item.signedBowls);

    row.netMovement += amount;

    if (item.type === "DEPOSIT") row.depositedBowls += amount;
    if (item.type === "CONSUMPTION") row.consumedBowls += -amount;
    if (item.type === "ADJUSTMENT") row.adjustedBowls += amount;
    if (item.type === "SETTLEMENT") row.settledBowls += amount;
  }

  return {
    summary: {
      transactionCount: transactions.length,
      totalDepositedBowls: fromRiceUnits(
        [...residents.values()].reduce(
          (sum, item) => sum + item.depositedBowls,
          0n,
        ),
      ),
      totalConsumedBowls: fromRiceUnits(
        [...residents.values()].reduce(
          (sum, item) => sum + item.consumedBowls,
          0n,
        ),
      ),
    },

    residents: [...residents.values()].map((item) => ({
      membershipId: item.membershipId,
      resident: item.resident,
      depositedBowls: fromRiceUnits(item.depositedBowls),
      consumedBowls: fromRiceUnits(item.consumedBowls),
      adjustedBowls: fromRiceUnits(item.adjustedBowls),
      settledBowls: fromRiceUnits(item.settledBowls),
      netMovementBowls: fromRiceUnits(item.netMovement),
    })),

    transactions: transactions.map((item) => ({
      id: item.id,
      membershipId: item.membershipId,
      resident: item.membership.user,
      type: item.type,
      signedBowls: item.signedBowls.toString(),
      depositKg: item.depositKg?.toString() ?? null,
      session: item.session,
      plannedBowls: item.plannedBowls?.toString() ?? null,
      actualBowls: item.actualBowls?.toString() ?? null,
      riceStatus: item.riceStatus,
      transactionDate: item.transactionDate,
      description: item.description,
      originalTransactionId: item.originalTransactionId,
      correctionReason: item.correctionReason,
    })),
  };
}

// --------------------------------------------------
// RESIDENT SETTLEMENT REPORT
// --------------------------------------------------

export async function getSettlementReport({ workspaceId, cycleId }) {
  await getCycle(workspaceId, cycleId);

  const settlements = await prisma.residentSettlement.findMany({
    where: { workspaceId, cycleId },
    include: {
      membership: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return {
    summary: {
      total: settlements.length,
      completed: settlements.filter((item) => item.status === "COMPLETED")
        .length,
      pending: settlements.filter((item) => item.status === "PENDING").length,
      inProgress: settlements.filter((item) => item.status === "IN_PROGRESS")
        .length,
    },

    settlements: settlements.map((item) => ({
      id: item.id,
      membershipId: item.membershipId,
      resident: item.membership.user,
      status: item.status,
      moneyBalance: item.moneyBalance.toString(),
      riceBalanceBowls: item.riceBalanceBowls.toString(),
      riceMethod: item.riceMethod,
      riceQuantityKg: item.riceQuantityKg?.toString() ?? null,
      ricePricePerKg: item.ricePricePerKg?.toString() ?? null,
      riceCashAmount: item.riceCashAmount?.toString() ?? null,
      moneySettledAmount: item.moneySettledAmount?.toString() ?? null,
      riceSettledBowls: item.riceSettledBowls?.toString() ?? null,
      confirmedAt: item.confirmedAt,
      notes: item.notes,
      proofFileId: item.proofFileId,
    })),
  };
}
