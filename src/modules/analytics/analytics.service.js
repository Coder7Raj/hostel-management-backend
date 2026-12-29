import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";
import {
  fromFdeUnits,
  fromPaisa,
  fromRiceUnits,
  toFdeUnits,
  toPaisa,
  toRiceUnits,
} from "../monthly-cycles/monthly-financial.utils.js";
import {
  getMealReport,
  getMonthlyOverview,
  getRiceReport,
  getSettlementReport,
} from "../reports/reports.service.js";

export async function getDashboardOverview({ workspaceId }) {
  const [cycle, membershipGroups] = await Promise.all([
    prisma.monthlyCycle.findFirst({
      where: { workspaceId },
      orderBy: [{ startsAt: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
      },
    }),

    prisma.membership.groupBy({
      by: ["status"],
      where: { workspaceId },
      _count: {
        _all: true,
      },
    }),
  ]);

  const membershipCounts = {
    active: 0,
    left: 0,
    pending: 0,
  };

  for (const group of membershipGroups) {
    const key = group.status.toLowerCase();

    if (Object.hasOwn(membershipCounts, key)) {
      membershipCounts[key] = group._count._all;
    }
  }

  const overview = cycle
    ? await getMonthlyOverview({
        workspaceId,
        cycleId: cycle.id,
      })
    : null;

  return {
    residents: {
      total: Object.values(membershipCounts).reduce(
        (sum, count) => sum + count,
        0,
      ),
      active: membershipCounts.active,
      left: membershipCounts.left,
      pending: membershipCounts.pending,
    },

    cycle: overview?.cycle ?? null,

    financial: overview?.financial ?? {
      totalMarketExpense: 0,
      totalExtraExpense: 0,
      totalFde: 0,
      mealRate: 0,
      totalMoneyDeposits: 0,
      totalMoneyWithdrawals: 0,
    },

    meals: overview?.meals ?? {
      totalPlans: 0,
      publishedPlans: 0,
      lockedPlans: 0,
      draftPlans: 0,
      reviewPlans: 0,
    },

    rice: overview?.rice ?? {
      totalTransactions: 0,
      depositedBowls: 0,
      consumedBowls: 0,
    },

    settlements: overview?.settlements ?? {
      total: 0,
      completed: 0,
      pending: 0,
      inProgress: 0,
    },
  };
}

export async function getResidentAnalytics({ workspaceId, cycleId }) {
  const cycle = cycleId
    ? await prisma.monthlyCycle.findFirst({
        where: { id: cycleId, workspaceId },
      })
    : await prisma.monthlyCycle.findFirst({
        where: { workspaceId },
        orderBy: [{ startsAt: "desc" }, { createdAt: "desc" }],
      });

  if (cycleId && !cycle) {
    throw new HttpError(404, "Monthly cycle not found.");
  }

  const memberships = await prisma.membership.findMany({
    where: {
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
      monthlyStatements: cycle
        ? {
            where: { cycleId: cycle.id },
            take: 1,
          }
        : false,
      mealPlans: cycle
        ? {
            where: { cycleId: cycle.id },
            select: {
              fde: true,
              status: true,
              category: true,
            },
          }
        : false,
    },
    orderBy: { createdAt: "asc" },
  });

  const residents = memberships.map((membership) => {
    const snapshot = membership.monthlyStatements?.[0] ?? null;
    const plans = membership.mealPlans ?? [];

    const totalFde = plans.reduce(
      (sum, plan) => sum + toFdeUnits(plan.fde),
      0n,
    );

    return {
      membershipId: membership.id,
      user: membership.user,
      status: membership.status,

      meals: {
        totalPlans: plans.length,
        publishedPlans: plans.filter((plan) => plan.status === "PUBLISHED")
          .length,
        lockedPlans: plans.filter((plan) => plan.status === "LOCKED").length,
        totalFde: fromFdeUnits(totalFde),
      },

      moneyBalance: snapshot
        ? fromPaisa(toPaisa(snapshot.closingMoneyBalance))
        : null,

      riceBalanceBowls: snapshot
        ? fromRiceUnits(toRiceUnits(snapshot.closingRiceBowls))
        : null,

      snapshotAvailable: Boolean(snapshot),
    };
  });

  return {
    cycle: cycle
      ? {
          id: cycle.id,
          year: cycle.year,
          month: cycle.month,
          status: cycle.status,
        }
      : null,

    summary: {
      totalResidents: residents.length,
      activeResidents: residents.filter(
        (resident) => resident.status === "ACTIVE",
      ).length,
      leftResidents: residents.filter((resident) => resident.status === "LEFT")
        .length,
      residentsWithSnapshots: residents.filter(
        (resident) => resident.snapshotAvailable,
      ).length,
    },

    residents,
  };
}

export async function getFinancialAnalytics({
  workspaceId,
  cycleId,
  months = 6,
}) {
  let selectedCycle = null;

  if (cycleId) {
    selectedCycle = await prisma.monthlyCycle.findFirst({
      where: {
        id: cycleId,
        workspaceId,
      },
    });

    if (!selectedCycle) {
      throw new HttpError(404, "Monthly cycle not found.");
    }
  }

  const recentCycles = await prisma.monthlyCycle.findMany({
    where: { workspaceId },
    orderBy: [{ startsAt: "desc" }, { createdAt: "desc" }],
    take: months,
  });

  if (!selectedCycle) {
    selectedCycle = recentCycles[0] ?? null;
  }

  const cycles = [...recentCycles];

  if (selectedCycle && !cycles.some((cycle) => cycle.id === selectedCycle.id)) {
    cycles.push(selectedCycle);
  }

  cycles.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());

  const overviews = await Promise.all(
    cycles.map((cycle) =>
      getMonthlyOverview({
        workspaceId,
        cycleId: cycle.id,
      }),
    ),
  );

  const overviewByCycleId = new Map(
    overviews.map((overview) => [overview.cycle.id, overview]),
  );

  const selectedOverview = selectedCycle
    ? overviewByCycleId.get(selectedCycle.id)
    : null;

  const financial = selectedOverview?.financial ?? {
    totalMarketExpense: 0,
    totalExtraExpense: 0,
    totalFde: 0,
    mealRate: 0,
    totalMoneyDeposits: 0,
    totalMoneyWithdrawals: 0,
  };

  const totalExpenses =
    financial.totalMarketExpense + financial.totalExtraExpense;

  return {
    cycle: selectedOverview?.cycle ?? null,

    summary: {
      totalMarketExpense: financial.totalMarketExpense,
      totalExtraExpense: financial.totalExtraExpense,
      totalExpenses,
      totalFde: financial.totalFde,
      mealRate: financial.mealRate,
      totalMoneyDeposits: financial.totalMoneyDeposits,
      totalMoneyWithdrawals: financial.totalMoneyWithdrawals,
      netCashFlow:
        financial.totalMoneyDeposits - financial.totalMoneyWithdrawals,
      currency: "BDT",
    },

    trends: overviews.map((overview) => ({
      cycleId: overview.cycle.id,
      year: overview.cycle.year,
      month: overview.cycle.month,
      status: overview.cycle.status,
      totalMarketExpense: overview.financial.totalMarketExpense,
      totalExtraExpense: overview.financial.totalExtraExpense,
      totalExpenses:
        overview.financial.totalMarketExpense +
        overview.financial.totalExtraExpense,
      totalFde: overview.financial.totalFde,
      mealRate: overview.financial.mealRate,
      totalMoneyDeposits: overview.financial.totalMoneyDeposits,
      totalMoneyWithdrawals: overview.financial.totalMoneyWithdrawals,
    })),
  };
}

export async function getMealAnalytics({ workspaceId, cycleId }) {
  const cycle = cycleId
    ? await prisma.monthlyCycle.findFirst({
        where: { id: cycleId, workspaceId },
      })
    : await prisma.monthlyCycle.findFirst({
        where: { workspaceId },
        orderBy: [{ startsAt: "desc" }, { createdAt: "desc" }],
      });

  if (cycleId && !cycle) {
    throw new HttpError(404, "Monthly cycle not found.");
  }

  if (!cycle) {
    return {
      cycle: null,
      summary: null,
      daily: [],
      residents: [],
    };
  }

  const report = await getMealReport({
    workspaceId,
    cycleId: cycle.id,
  });

  const records = report.records;

  const summary = {
    ...report.summary,

    fullPlans: records.filter((item) => item.category.startsWith("FULL"))
      .length,

    halfPlans: records.filter((item) => item.category.startsWith("HALF"))
      .length,

    offPlans: records.filter((item) => item.category === "OFF").length,

    breakfastCount: records.filter((item) => item.breakfast).length,

    lunchCount: records.filter((item) => item.lunch).length,

    dinnerCount: records.filter((item) => item.dinner).length,

    publicationStatus: {
      draft: records.filter((item) => item.status === "DRAFT").length,
      review: records.filter((item) => item.status === "REVIEW").length,
      published: records.filter((item) => item.status === "PUBLISHED").length,
      locked: records.filter((item) => item.status === "LOCKED").length,
    },
  };

  return {
    cycle: {
      id: cycle.id,
      year: cycle.year,
      month: cycle.month,
      status: cycle.status,
    },

    summary,

    daily: report.daily,

    residents: report.residents,
  };
}

export async function getRiceAnalytics({ workspaceId, cycleId }) {
  const cycle = cycleId
    ? await prisma.monthlyCycle.findFirst({
        where: { id: cycleId, workspaceId },
      })
    : await prisma.monthlyCycle.findFirst({
        where: { workspaceId },
        orderBy: [{ startsAt: "desc" }, { createdAt: "desc" }],
      });

  if (cycleId && !cycle) {
    throw new HttpError(404, "Monthly cycle not found.");
  }

  if (!cycle) {
    return {
      cycle: null,
      summary: null,
      residents: [],
      daily: [],
    };
  }

  const report = await getRiceReport({
    workspaceId,
    cycleId: cycle.id,
  });

  const transactions = report.transactions;

  const summary = {
    ...report.summary,

    totalAdjustments: transactions.filter((item) => item.type === "ADJUSTMENT")
      .length,

    totalSettlements: transactions.filter((item) => item.type === "SETTLEMENT")
      .length,

    adjustmentBowls: report.residents.reduce(
      (sum, item) => sum + item.adjustedBowls,
      0,
    ),

    settledBowls: report.residents.reduce(
      (sum, item) => sum + item.settledBowls,
      0,
    ),

    residentCount: report.residents.length,
  };

  const dailyMap = new Map();

  for (const transaction of transactions) {
    const date = transaction.transactionDate.toISOString().slice(0, 10);

    if (!dailyMap.has(date)) {
      dailyMap.set(date, {
        date,
        transactionCount: 0,
        depositBowls: 0,
        consumptionBowls: 0,
        adjustmentBowls: 0,
        settlementBowls: 0,
      });
    }

    const day = dailyMap.get(date);
    const amount = Number(transaction.signedBowls);

    day.transactionCount += 1;

    if (transaction.type === "DEPOSIT") {
      day.depositBowls += amount;
    } else if (transaction.type === "CONSUMPTION") {
      day.consumptionBowls += Math.abs(amount);
    } else if (transaction.type === "ADJUSTMENT") {
      day.adjustmentBowls += amount;
    } else if (transaction.type === "SETTLEMENT") {
      day.settlementBowls += amount;
    }
  }

  return {
    cycle: {
      id: cycle.id,
      year: cycle.year,
      month: cycle.month,
      status: cycle.status,
    },

    summary,

    residents: report.residents,

    daily: [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

function summarizeSettlements(settlements, reportSummary) {
  const totalMoneyBalance = settlements.reduce(
    (sum, item) => sum + toPaisa(item.moneyBalance),
    0n,
  );

  const totalRiceBalanceBowls = settlements.reduce(
    (sum, item) => sum + toRiceUnits(item.riceBalanceBowls),
    0n,
  );

  const totalMoneySettledAmount = settlements.reduce(
    (sum, item) => sum + toPaisa(item.moneySettledAmount ?? "0"),
    0n,
  );

  const totalRiceSettledBowls = settlements.reduce(
    (sum, item) => sum + toRiceUnits(item.riceSettledBowls ?? "0"),
    0n,
  );

  return {
    total: reportSummary.total,
    completed: reportSummary.completed,
    pending: reportSummary.pending,
    inProgress: reportSummary.inProgress,

    residentCount: new Set(settlements.map((item) => item.membershipId)).size,

    totalMoneyBalance: fromPaisa(totalMoneyBalance),
    totalRiceBalanceBowls: fromRiceUnits(totalRiceBalanceBowls),

    totalMoneySettledAmount: fromPaisa(totalMoneySettledAmount),
    totalRiceSettledBowls: fromRiceUnits(totalRiceSettledBowls),

    currency: "BDT",
  };
}

export async function getSettlementAnalytics({
  workspaceId,
  cycleId,
  months = 6,
}) {
  let selectedCycle = null;

  if (cycleId) {
    selectedCycle = await prisma.monthlyCycle.findFirst({
      where: {
        id: cycleId,
        workspaceId,
      },
    });

    if (!selectedCycle) {
      throw new HttpError(404, "Monthly cycle not found.");
    }
  }

  const recentCycles = await prisma.monthlyCycle.findMany({
    where: { workspaceId },
    orderBy: [{ startsAt: "desc" }, { createdAt: "desc" }],
    take: months,
  });

  if (!selectedCycle) {
    selectedCycle = recentCycles[0] ?? null;
  }

  if (!selectedCycle) {
    return {
      cycle: null,
      summary: null,
      settlements: [],
      trends: [],
    };
  }

  const cycles = [...recentCycles];

  if (!cycles.some((cycle) => cycle.id === selectedCycle.id)) {
    cycles.push(selectedCycle);
  }

  cycles.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());

  const reports = await Promise.all(
    cycles.map((cycle) =>
      getSettlementReport({
        workspaceId,
        cycleId: cycle.id,
      }),
    ),
  );

  const reportByCycleId = new Map(
    cycles.map((cycle, index) => [cycle.id, reports[index]]),
  );

  const selectedReport = reportByCycleId.get(selectedCycle.id);
  const settlements = selectedReport.settlements;

  return {
    cycle: {
      id: selectedCycle.id,
      year: selectedCycle.year,
      month: selectedCycle.month,
      status: selectedCycle.status,
    },

    summary: summarizeSettlements(settlements, selectedReport.summary),

    settlements,

    trends: cycles.map((cycle) => {
      const report = reportByCycleId.get(cycle.id);

      return {
        cycleId: cycle.id,
        year: cycle.year,
        month: cycle.month,
        status: cycle.status,

        ...summarizeSettlements(report.settlements, report.summary),
      };
    }),
  };
}
