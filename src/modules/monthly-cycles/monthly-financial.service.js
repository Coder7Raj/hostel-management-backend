import { Prisma } from "@prisma/client";
import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";

import {
  allocateMealCosts,
  fromFdeUnits,
  fromPaisa,
  fromRateUnits,
  fromRiceUnits,
  getDhakaDateKey,
  isMembershipEligibleOnDate,
  roundDivide,
  toFdeUnits,
  toPaisa,
  toRiceUnits,
} from "./monthly-financial.utils.js";

import { createNotifications } from "../notifications/notification.service.js";

const RICE_CASH_PREFIX = "RICE_CASH_SETTLEMENT:";
const MEAL_COST_PREFIX = "MONTHLY_MEAL_COST:";

function mealCostDescription(cycleId) {
  return `${MEAL_COST_PREFIX}${cycleId}`;
}

async function getCycle(tx, workspaceId, cycleId) {
  const cycle = await tx.monthlyCycle.findFirst({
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

async function createAudit(tx, data) {
  await tx.auditLog.create({
    data: {
      workspaceId: data.workspaceId,
      membershipId: data.membershipId ?? null,
      actorUserId: data.actorUserId,
      action: data.action,
      entityType: data.entityType,
      entityId: data.entityId,
      oldValues: data.oldValues ?? undefined,
      newValues: data.newValues ?? undefined,
      reason: data.reason ?? undefined,
    },
  });
}

function getCycleDays(cycle) {
  const days = [];

  for (
    let timestamp = cycle.startsAt.getTime();
    timestamp < cycle.endsAt.getTime();
    timestamp += 24 * 60 * 60 * 1000
  ) {
    days.push(new Date(timestamp));
  }

  return days;
}

function calculateMealRate(totalMarketPaisa, totalFde) {
  if (totalFde <= 0n) return 0n;

  // Rate is stored with four decimal places.
  return roundDivide(totalMarketPaisa * 100n, totalFde);
}

function calculateEffectiveMealCost(transactions, baseTransaction) {
  if (!baseTransaction) return 0n;

  const base = toPaisa(baseTransaction.signedAmount);

  const adjustments = transactions
    .filter(
      (item) =>
        item.type === "ADJUSTMENT" &&
        item.originalTransactionId === baseTransaction.id,
    )
    .reduce((sum, item) => sum + toPaisa(item.signedAmount), 0n);

  return base + adjustments;
}

async function getOpeningBalances({
  tx,
  cycle,
  memberships,
  currentSnapshots,
}) {
  const membershipIds = memberships.map((item) => item.id);

  if (!membershipIds.length) {
    return new Map();
  }

  const previousSnapshots = await tx.monthlyAccountSnapshot.findMany({
    where: {
      membershipId: { in: membershipIds },
      cycle: {
        startsAt: { lt: cycle.startsAt },
      },
    },
    include: {
      cycle: {
        select: {
          id: true,
          startsAt: true,
        },
      },
    },
  });

  const historicalMoney = await tx.moneyTransaction.findMany({
    where: {
      workspaceId: cycle.workspaceId,
      membershipId: { in: membershipIds },
      cycle: {
        startsAt: { lt: cycle.startsAt },
      },
    },
    select: {
      membershipId: true,
      signedAmount: true,
      description: true,
    },
  });

  const historicalRice = await tx.riceTransaction.findMany({
    where: {
      workspaceId: cycle.workspaceId,
      membershipId: { in: membershipIds },
      cycle: {
        startsAt: { lt: cycle.startsAt },
      },
    },
    select: {
      membershipId: true,
      signedBowls: true,
    },
  });

  const result = new Map();

  for (const membership of memberships) {
    const currentSnapshot = currentSnapshots.get(membership.id);

    if (currentSnapshot) {
      result.set(membership.id, {
        money: toPaisa(currentSnapshot.openingMoneyBalance),
        rice: toRiceUnits(currentSnapshot.openingRiceBowls),
      });

      continue;
    }

    const previousSnapshot = previousSnapshots
      .filter((item) => item.membershipId === membership.id)
      .sort(
        (a, b) => b.cycle.startsAt.getTime() - a.cycle.startsAt.getTime(),
      )[0];

    if (previousSnapshot) {
      result.set(membership.id, {
        money: toPaisa(previousSnapshot.closingMoneyBalance),
        rice: toRiceUnits(previousSnapshot.closingRiceBowls),
      });

      continue;
    }

    // First financial snapshot for this resident:
    // derive opening balances from all previously recorded ledger entries.
    const money = historicalMoney
      .filter(
        (item) =>
          item.membershipId === membership.id &&
          !item.description?.startsWith(RICE_CASH_PREFIX),
      )
      .reduce((sum, item) => sum + toPaisa(item.signedAmount), 0n);

    const rice = historicalRice
      .filter((item) => item.membershipId === membership.id)
      .reduce((sum, item) => sum + toRiceUnits(item.signedBowls), 0n);

    result.set(membership.id, { money, rice });
  }

  return result;
}

async function buildFinancialPreview(tx, workspaceId, cycleId) {
  const cycle = await getCycle(tx, workspaceId, cycleId);

  const memberships = await tx.membership.findMany({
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
    },
    orderBy: { createdAt: "asc" },
  });

  const membershipIds = memberships.map((item) => item.id);

  const [plans, marketEntries, expenses, currentMoney, currentRice, snapshots] =
    await Promise.all([
      tx.mealPlan.findMany({
        where: {
          workspaceId,
          cycleId,
        },
      }),

      tx.marketEntry.findMany({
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
      }),

      tx.expense.findMany({
        where: {
          workspaceId,
          cycleId,
        },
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

      tx.moneyTransaction.findMany({
        where: {
          workspaceId,
          cycleId,
        },
      }),

      tx.riceTransaction.findMany({
        where: {
          workspaceId,
          cycleId,
        },
      }),

      tx.monthlyAccountSnapshot.findMany({
        where: { cycleId },
      }),
    ]);

  const effectiveMarketEntries = marketEntries.map((entry) => {
    const latest = entry.corrections[0];

    return latest ? { ...entry, amount: latest.amount } : entry;
  });

  const effectiveExpenses = expenses.map((expense) => {
    const latest = expense.corrections[0];

    return latest
      ? {
          ...expense,
          category: latest.category,
          title: latest.title,
          description: latest.description,
          totalAmount: latest.totalAmount,
          expenseDate: latest.expenseDate,
          receiptFileId: latest.receiptFileId,
          allocations: latest.allocations,
        }
      : expense;
  });

  const blockers = [];
  const warnings = [];

  if (cycle.endsAt > new Date()) {
    blockers.push(
      "The monthly cycle has not ended yet. Financial closing is only allowed after the cycle ends.",
    );
  }

  const currentSnapshotMap = new Map(
    snapshots.map((item) => [item.membershipId, item]),
  );

  const openingBalances = await getOpeningBalances({
    tx,
    cycle,
    memberships,
    currentSnapshots: currentSnapshotMap,
  });

  // --------------------------------------------------
  // Validate daily meal-plan completeness
  // --------------------------------------------------

  const planMap = new Map();

  for (const plan of plans) {
    const key = `${plan.membershipId}:${getDhakaDateKey(plan.mealDate)}`;
    planMap.set(key, plan);
  }

  let expectedPlanCount = 0;
  const eligibleFde = new Map(memberships.map((item) => [item.id, 0n]));

  const cycleDays = getCycleDays(cycle);

  for (const date of cycleDays) {
    for (const membership of memberships) {
      if (!isMembershipEligibleOnDate(membership, date)) {
        continue;
      }

      expectedPlanCount += 1;

      const key = `${membership.id}:${getDhakaDateKey(date)}`;
      const plan = planMap.get(key);

      if (!plan) {
        blockers.push(
          `Missing meal plan for ${membership.user.name} on ${getDhakaDateKey(date)}.`,
        );
        continue;
      }

      if (!["PUBLISHED", "LOCKED"].includes(plan.status)) {
        blockers.push(
          `Meal plan for ${membership.user.name} on ${getDhakaDateKey(date)} is not published or locked.`,
        );
        continue;
      }

      eligibleFde.set(
        membership.id,
        eligibleFde.get(membership.id) + toFdeUnits(plan.fde),
      );
    }
  }

  if (plans.length !== expectedPlanCount) {
    warnings.push(
      `Expected ${expectedPlanCount} eligible meal plans but found ${plans.length}. Check for plans assigned to residents outside their eligible dates.`,
    );
  }

  // --------------------------------------------------
  // Market expense and meal rate
  // --------------------------------------------------

  const totalMarketPaisa = effectiveMarketEntries.reduce(
    (sum, entry) => sum + toPaisa(entry.amount),
    0n,
  );
  const totalFde = [...eligibleFde.values()].reduce(
    (sum, value) => sum + value,
    0n,
  );

  if (totalMarketPaisa > 0n && totalFde === 0n) {
    blockers.push(
      "Market expenses exist, but total FDE is zero. Meal rate cannot be calculated.",
    );
  }

  const mealRate = calculateMealRate(totalMarketPaisa, totalFde);

  const mealCostAllocation = allocateMealCosts(totalMarketPaisa, eligibleFde);

  // --------------------------------------------------
  // Validate extra expense allocations
  // --------------------------------------------------

  for (const expense of effectiveExpenses) {
    const allocated = expense.allocations.reduce(
      (sum, item) => sum + toPaisa(item.amount),
      0n,
    );

    const expected = toPaisa(expense.totalAmount);

    if (allocated !== expected) {
      blockers.push(
        `Expense "${expense.title}" has an allocation mismatch. Expected ${fromPaisa(expected)}, allocated ${fromPaisa(allocated)}.`,
      );
    }

    if (!expense.allocations.length && expected > 0n) {
      blockers.push(`Expense "${expense.title}" has no resident allocations.`);
    }
  }

  // --------------------------------------------------
  // Check previously completed resident departures
  // --------------------------------------------------

  const leftMembershipIds = memberships
    .filter((item) => item.status === "LEFT")
    .map((item) => item.id);

  if (leftMembershipIds.length) {
    const completedSettlements = await tx.residentSettlement.findMany({
      where: {
        workspaceId,
        membershipId: { in: leftMembershipIds },
        status: "COMPLETED",
      },
      select: { membershipId: true },
    });

    const settledIds = new Set(
      completedSettlements.map((item) => item.membershipId),
    );

    for (const membership of memberships) {
      if (membership.status === "LEFT" && !settledIds.has(membership.id)) {
        blockers.push(
          `Resident ${membership.user.name} has LEFT the workspace without a completed settlement.`,
        );
      }
    }
  }

  // --------------------------------------------------
  // Current ledger totals
  // --------------------------------------------------

  const moneyByMembership = new Map();
  const riceByMembership = new Map();

  for (const membership of memberships) {
    moneyByMembership.set(membership.id, 0n);
    riceByMembership.set(membership.id, 0n);
  }

  for (const transaction of currentMoney) {
    if (transaction.description?.startsWith(RICE_CASH_PREFIX)) {
      continue;
    }

    moneyByMembership.set(
      transaction.membershipId,
      (moneyByMembership.get(transaction.membershipId) ?? 0n) +
        toPaisa(transaction.signedAmount),
    );
  }

  for (const transaction of currentRice) {
    riceByMembership.set(
      transaction.membershipId,
      (riceByMembership.get(transaction.membershipId) ?? 0n) +
        toRiceUnits(transaction.signedBowls),
    );
  }

  // --------------------------------------------------
  // Calculate current and projected resident balances
  // --------------------------------------------------

  const residents = memberships.map((membership) => {
    const opening = openingBalances.get(membership.id) ?? {
      money: 0n,
      rice: 0n,
    };

    const fde = eligibleFde.get(membership.id) ?? 0n;
    const mealCost = mealCostAllocation.allocations.get(membership.id) ?? 0n;

    const marker = mealCostDescription(cycleId);

    const baseTransactions = currentMoney.filter(
      (item) =>
        item.membershipId === membership.id &&
        item.type === "MEAL_COST" &&
        item.description === marker,
    );

    if (baseTransactions.length > 1) {
      blockers.push(
        `Duplicate monthly meal-cost transactions found for ${membership.user.name}.`,
      );
    }

    const base = baseTransactions[0] ?? null;

    const effectiveMealCostSigned = calculateEffectiveMealCost(
      currentMoney,
      base,
    );

    const targetMealCostSigned = -mealCost;

    const mealCostDifference = targetMealCostSigned - effectiveMealCostSigned;

    const currentMoneyTotal = moneyByMembership.get(membership.id) ?? 0n;

    const closingMoney = opening.money + currentMoneyTotal + mealCostDifference;

    const closingRice =
      opening.rice + (riceByMembership.get(membership.id) ?? 0n);

    return {
      membershipId: membership.id,
      resident: membership.user,
      membershipStatus: membership.status,

      openingMoneyBalance: fromPaisa(opening.money),
      closingMoneyBalance: fromPaisa(closingMoney),

      openingRiceBowls: fromRiceUnits(opening.rice),
      closingRiceBowls: fromRiceUnits(closingRice),

      totalFde: fromFdeUnits(fde),
      mealRate: fromRateUnits(mealRate),
      mealCost: fromPaisa(mealCost),

      mealCostDifference: fromPaisa(mealCostDifference),
    };
  });

  return {
    cycle: {
      id: cycle.id,
      year: cycle.year,
      month: cycle.month,
      status: cycle.status,
      startsAt: cycle.startsAt,
      endsAt: cycle.endsAt,
    },

    summary: {
      residentCount: memberships.length,
      expectedMealPlans: expectedPlanCount,
      recordedMealPlans: plans.length,

      totalMarketExpense: fromPaisa(totalMarketPaisa),
      totalFde: fromFdeUnits(totalFde),
      mealRate: fromRateUnits(mealRate),

      totalMealCost: fromPaisa(
        [...mealCostAllocation.allocations.values()].reduce(
          (sum, value) => sum + value,
          0n,
        ),
      ),

      expenseCount: effectiveExpenses.length,
      moneyTransactionCount: currentMoney.length,
      riceTransactionCount: currentRice.length,
    },

    blockers,
    warnings,
    canClose: blockers.length === 0,
    residents,
  };
}

export async function getMonthlyFinancialSummary({ workspaceId, cycleId }) {
  return prisma.$transaction(
    (tx) => buildFinancialPreview(tx, workspaceId, cycleId),
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}

export async function closeMonthlyFinancialCycle({
  workspaceId,
  cycleId,
  actorUserId,
  actorMembershipId,
}) {
  return prisma.$transaction(
    async (tx) => {
      const cycle = await getCycle(tx, workspaceId, cycleId);

      if (!["READY_FOR_REVIEW", "REOPENED"].includes(cycle.status)) {
        throw new HttpError(
          409,
          `Cannot financially close a cycle with status ${cycle.status}.`,
        );
      }

      const preview = await buildFinancialPreview(tx, workspaceId, cycleId);

      if (!preview.canClose) {
        throw new HttpError(
          409,
          `Financial closing blocked: ${preview.blockers.join(" | ")}`,
        );
      }

      const closeDate = new Date(cycle.endsAt.getTime() - 1000);
      const marker = mealCostDescription(cycleId);

      // --------------------------------------------------
      // Post meal costs or append adjustments
      // --------------------------------------------------

      for (const resident of preview.residents) {
        const targetCost = toPaisa(resident.mealCost);

        const base = await tx.moneyTransaction.findFirst({
          where: {
            workspaceId,
            cycleId,
            membershipId: resident.membershipId,
            type: "MEAL_COST",
            description: marker,
          },
        });

        if (!base) {
          if (targetCost > 0n) {
            const created = await tx.moneyTransaction.create({
              data: {
                workspaceId,
                cycleId,
                membershipId: resident.membershipId,
                type: "MEAL_COST",
                signedAmount: fromPaisa(-targetCost),
                transactionDate: closeDate,
                description: marker,
                actorUserId,
              },
            });

            await createAudit(tx, {
              workspaceId,
              membershipId: actorMembershipId,
              actorUserId,
              action: "CREATE",
              entityType: "MONEY_TRANSACTION",
              entityId: created.id,
              newValues: {
                type: "MEAL_COST",
                residentMembershipId: resident.membershipId,
                signedAmount: fromPaisa(-targetCost),
                cycleId,
              },
            });
          }

          continue;
        }

        const allTransactions = await tx.moneyTransaction.findMany({
          where: {
            workspaceId,
            cycleId,
            membershipId: resident.membershipId,
          },
        });

        const effective = calculateEffectiveMealCost(allTransactions, base);

        const target = -targetCost;
        const difference = target - effective;

        if (difference !== 0n) {
          const adjustment = await tx.moneyTransaction.create({
            data: {
              workspaceId,
              cycleId,
              membershipId: resident.membershipId,
              type: "ADJUSTMENT",
              signedAmount: fromPaisa(difference),
              transactionDate: closeDate,
              description: `Monthly meal-cost recalculation for ${cycle.year}-${String(cycle.month).padStart(2, "0")}`,
              originalTransactionId: base.id,
              correctionReason:
                cycle.status === "REOPENED"
                  ? (cycle.reopenReason ?? "Monthly cycle reopened.")
                  : "Monthly financial closing reconciliation.",
              actorUserId,
            },
          });

          await createAudit(tx, {
            workspaceId,
            membershipId: actorMembershipId,
            actorUserId,
            action: "ADJUST",
            entityType: "MONEY_TRANSACTION",
            entityId: adjustment.id,
            oldValues: {
              effectiveMealCost: fromPaisa(effective),
            },
            newValues: {
              targetMealCost: fromPaisa(target),
              adjustment: fromPaisa(difference),
              originalTransactionId: base.id,
            },
            reason:
              cycle.reopenReason ?? "Monthly financial closing reconciliation.",
          });
        }
      }

      // --------------------------------------------------
      // Generate/update account snapshots
      // --------------------------------------------------

      const finalMoneyTransactions = await tx.moneyTransaction.findMany({
        where: { workspaceId, cycleId },
      });

      const finalRiceTransactions = await tx.riceTransaction.findMany({
        where: { workspaceId, cycleId },
      });

      const snapshotResults = [];

      for (const resident of preview.residents) {
        const money = finalMoneyTransactions
          .filter(
            (item) =>
              item.membershipId === resident.membershipId &&
              !item.description?.startsWith(RICE_CASH_PREFIX),
          )
          .reduce(
            (sum, item) => sum + toPaisa(item.signedAmount),
            toPaisa(resident.openingMoneyBalance),
          );

        const rice = finalRiceTransactions
          .filter((item) => item.membershipId === resident.membershipId)
          .reduce(
            (sum, item) => sum + toRiceUnits(item.signedBowls),
            toRiceUnits(resident.openingRiceBowls),
          );

        const existing = await tx.monthlyAccountSnapshot.findUnique({
          where: {
            cycleId_membershipId: {
              cycleId,
              membershipId: resident.membershipId,
            },
          },
        });

        const snapshotData = {
          openingMoneyBalance: resident.openingMoneyBalance,
          closingMoneyBalance: fromPaisa(money),

          openingRiceBowls: resident.openingRiceBowls,
          closingRiceBowls: fromRiceUnits(rice),

          totalFde: resident.totalFde,
          mealRate: resident.mealRate,
          mealCost: resident.mealCost,

          generatedAt: new Date(),
        };

        const snapshot = await tx.monthlyAccountSnapshot.upsert({
          where: {
            cycleId_membershipId: {
              cycleId,
              membershipId: resident.membershipId,
            },
          },
          create: {
            cycleId,
            membershipId: resident.membershipId,
            ...snapshotData,
          },
          update: snapshotData,
        });

        await createAudit(tx, {
          workspaceId,
          membershipId: actorMembershipId,
          actorUserId,
          action: existing ? "UPDATE" : "CREATE",
          entityType: "MONTHLY_ACCOUNT_SNAPSHOT",
          entityId: snapshot.id,
          oldValues: existing
            ? {
                openingMoneyBalance: existing.openingMoneyBalance.toString(),
                closingMoneyBalance: existing.closingMoneyBalance.toString(),
                openingRiceBowls: existing.openingRiceBowls.toString(),
                closingRiceBowls: existing.closingRiceBowls.toString(),
                totalFde: existing.totalFde.toString(),
                mealRate: existing.mealRate.toString(),
                mealCost: existing.mealCost.toString(),
              }
            : null,
          newValues: {
            openingMoneyBalance: snapshot.openingMoneyBalance.toString(),
            closingMoneyBalance: snapshot.closingMoneyBalance.toString(),
            openingRiceBowls: snapshot.openingRiceBowls.toString(),
            closingRiceBowls: snapshot.closingRiceBowls.toString(),
            totalFde: snapshot.totalFde.toString(),
            mealRate: snapshot.mealRate.toString(),
            mealCost: snapshot.mealCost.toString(),
          },
        });

        snapshotResults.push(snapshot);
      }

      // --------------------------------------------------
      // Close cycle atomically with snapshots
      // --------------------------------------------------

      const updateResult = await tx.monthlyCycle.updateMany({
        where: {
          id: cycleId,
          workspaceId,
          status: cycle.status,
        },
        data: {
          status: "CLOSED",
          closedAt: new Date(),
          closedById: actorUserId,
          closeVersion: { increment: 1 },
        },
      });

      if (updateResult.count !== 1) {
        throw new HttpError(
          409,
          "The monthly cycle changed during closing. Try again.",
        );
      }

      await tx.monthlyCycleEvent.create({
        data: {
          workspaceId,
          cycleId,
          actorUserId,
          fromStatus: cycle.status,
          toStatus: "CLOSED",
          reason: `Financial close version ${cycle.closeVersion + 1}.`,
        },
      });

      await createAudit(tx, {
        workspaceId,
        membershipId: actorMembershipId,
        actorUserId,
        action: "CLOSE",
        entityType: "MONTHLY_CYCLE",
        entityId: cycleId,
        oldValues: {
          status: cycle.status,
          closeVersion: cycle.closeVersion,
        },
        newValues: {
          status: "CLOSED",
          closeVersion: cycle.closeVersion + 1,
          snapshotCount: snapshotResults.length,
          totalMarketExpense: preview.summary.totalMarketExpense,
          totalFde: preview.summary.totalFde,
          mealRate: preview.summary.mealRate,
        },
      });

      const recipients = await tx.membership.findMany({
        where: {
          workspaceId,
          status: "ACTIVE",
          ...(actorMembershipId
            ? {
                id: {
                  not: actorMembershipId,
                },
              }
            : {}),
        },
        select: {
          id: true,
        },
      });

      if (recipients.length > 0) {
        const cycleLabel = `${cycle.year}-${String(cycle.month).padStart(2, "0")}`;

        await createNotifications({
          tx,
          workspaceId,
          membershipIds: recipients.map((membership) => membership.id),
          title: "Monthly financial cycle closed",
          message: `The ${cycleLabel} monthly financial cycle has been successfully closed. Your monthly account snapshot is now available.`,
        });
      }

      return {
        cycle: {
          ...cycle,
          status: "CLOSED",
          closeVersion: cycle.closeVersion + 1,
        },
        summary: preview.summary,
        snapshotCount: snapshotResults.length,
        snapshots: snapshotResults.map((item) => ({
          id: item.id,
          membershipId: item.membershipId,
          openingMoneyBalance: item.openingMoneyBalance.toString(),
          closingMoneyBalance: item.closingMoneyBalance.toString(),
          openingRiceBowls: item.openingRiceBowls.toString(),
          closingRiceBowls: item.closingRiceBowls.toString(),
          totalFde: item.totalFde.toString(),
          mealRate: item.mealRate.toString(),
          mealCost: item.mealCost.toString(),
        })),
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 30000,
    },
  );
}
