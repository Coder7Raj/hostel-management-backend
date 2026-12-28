import { prisma } from "../../database/prisma.js";
import { getMonthlyOverview } from "../reports/reports.service.js";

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
