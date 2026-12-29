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
