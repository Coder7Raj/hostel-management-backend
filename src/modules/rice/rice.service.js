import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";

import { createNotifications } from "../notifications/notification.service.js";
import {
  assertDateInsideCycle,
  dateToDhakaString,
  fromHundredths,
  getPlannedBowls,
  kgToBowls,
  parseRiceDate,
  serializeRiceTransaction,
  toHundredths,
} from "./rice.utils.js";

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

function assertCycleOpen(cycle) {
  if (cycle.status !== "OPEN") {
    throw new HttpError(
      409,
      "Rice transactions require an OPEN monthly cycle.",
    );
  }
}

function assertCycleAllowsAdjustment(cycle, isHistoricalCorrection) {
  const expectedStatus = isHistoricalCorrection ? "REOPENED" : "OPEN";

  if (cycle.status !== expectedStatus) {
    throw new HttpError(
      409,
      isHistoricalCorrection
        ? "Historical rice corrections require a REOPENED monthly cycle."
        : "Rice adjustments require an OPEN monthly cycle.",
    );
  }
}

async function getEligibleMembership(tx, workspaceId, membershipId, date) {
  const membership = await tx.membership.findFirst({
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
    throw new HttpError(404, "Resident membership not found.");
  }

  const joiningDate =
    membership.firstMealDate ??
    membership.officialJoiningDate ??
    membership.joinedAt ??
    membership.createdAt;

  const leavingDate =
    membership.lastMealDate ??
    membership.officialLeavingDate ??
    membership.leftAt;

  const target = dateToDhakaString(date);

  if (target < dateToDhakaString(joiningDate)) {
    throw new HttpError(
      400,
      "Resident was not eligible for rice on this date.",
    );
  }

  if (leavingDate && target > dateToDhakaString(leavingDate)) {
    throw new HttpError(
      400,
      "Resident was not eligible for rice on this date.",
    );
  }

  return membership;
}

async function createAudit(
  tx,
  {
    workspaceId,
    membershipId,
    actorUserId,
    action,
    entityId,
    oldValues = null,
    newValues = null,
    reason = null,
  },
) {
  await tx.auditLog.create({
    data: {
      workspaceId,
      membershipId,
      actorUserId,
      action,
      entityType: "RICE_TRANSACTION",
      entityId,
      oldValues,
      newValues,
      reason,
    },
  });
}

async function calculateBalance(tx, workspaceId, cycleId, membershipId) {
  const transactions = await tx.riceTransaction.findMany({
    where: {
      workspaceId,
      cycleId,
      membershipId,
    },
    select: {
      signedBowls: true,
    },
  });

  const total = transactions.reduce(
    (sum, transaction) =>
      sum + toHundredths(transaction.signedBowls.toString()),
    0n,
  );

  return total;
}

// async function getLatestRiceStatus(tx, workspaceId, cycleId, membershipId) {
//   const latest = await tx.riceTransaction.findFirst({
//     where: {
//       workspaceId,
//       cycleId,
//       membershipId,
//       riceStatus: { not: null },
//     },
//     orderBy: {
//       createdAt: "desc",
//     },
//     select: {
//       riceStatus: true,
//     },
//   });

//   return latest?.riceStatus ?? null;
// }

export async function createRiceDeposit({
  workspaceId,
  cycleId,
  actorUserId,
  actorMembershipId,
  input,
}) {
  const date = parseRiceDate(input.transactionDate);
  const bowls = kgToBowls(input.depositKg);

  return prisma.$transaction(async (tx) => {
    const cycle = await getCycle(tx, workspaceId, cycleId);
    assertCycleOpen(cycle);
    assertDateInsideCycle(date, cycle);

    await getEligibleMembership(tx, workspaceId, input.membershipId, date);

    const transaction = await tx.riceTransaction.create({
      data: {
        workspaceId,
        cycleId,
        membershipId: input.membershipId,
        type: "DEPOSIT",
        signedBowls: bowls,
        depositKg: input.depositKg,
        transactionDate: date,
        description: input.description ?? `Rice deposit: ${input.depositKg} kg`,
        actorUserId,
      },
    });

    await createAudit(tx, {
      workspaceId,
      membershipId: actorMembershipId,
      actorUserId,
      action: "CREATE",
      entityId: transaction.id,
      newValues: {
        type: "DEPOSIT",
        membershipId: input.membershipId,
        depositKg: input.depositKg,
        signedBowls: bowls,
      },
    });

    await createNotifications({
      tx,
      workspaceId,
      membershipIds: [input.membershipId],
      title: "Rice deposited",
      message: `A rice deposit of ${input.depositKg} kg has been added to your hostel account.`,
      includeLeft: true,
    });

    return serializeRiceTransaction(transaction);
  });
}

export async function createRiceConsumption({
  workspaceId,
  cycleId,
  actorUserId,
  actorMembershipId,
  input,
}) {
  const date = parseRiceDate(input.transactionDate);

  return prisma.$transaction(async (tx) => {
    const cycle = await getCycle(tx, workspaceId, cycleId);
    assertCycleOpen(cycle);
    assertDateInsideCycle(date, cycle);

    await getEligibleMembership(tx, workspaceId, input.membershipId, date);

    const mealPlan = await tx.mealPlan.findFirst({
      where: {
        workspaceId,
        cycleId,
        membershipId: input.membershipId,
        mealDate: date,
      },
    });

    if (!mealPlan || !["PUBLISHED", "LOCKED"].includes(mealPlan.status)) {
      throw new HttpError(
        409,
        "A published meal plan is required before recording rice consumption.",
      );
    }

    const plannedBowls = getPlannedBowls(input.session, mealPlan);
    const actualBowls = input.actualBowls;
    const isDiscrepancy =
      toHundredths(plannedBowls) !== toHundredths(actualBowls);

    const mealEnabled = {
      BREAKFAST: mealPlan.breakfast,
      LUNCH: mealPlan.lunch,
      DINNER: mealPlan.dinner,
    }[input.session];

    if (!mealEnabled && !input.reason) {
      throw new HttpError(
        400,
        "A reason is required when rice is consumed for a meal marked OFF.",
      );
    }

    const existing = await tx.riceTransaction.findFirst({
      where: {
        workspaceId,
        cycleId,
        membershipId: input.membershipId,
        transactionDate: date,
        session: input.session,
        type: "CONSUMPTION",
      },
    });

    if (existing) {
      throw new HttpError(
        409,
        "Rice consumption for this resident, date, and session already exists. Use an adjustment to correct it.",
      );
    }

    const transaction = await tx.riceTransaction.create({
      data: {
        workspaceId,
        cycleId,
        membershipId: input.membershipId,
        type: "CONSUMPTION",
        signedBowls: `-${actualBowls}`,
        session: input.session,
        plannedBowls,
        actualBowls,
        transactionDate: date,
        description: input.description ?? `${input.session} rice consumption`,
        correctionReason: !mealEnabled ? input.reason : null,
        actorUserId,
      },
    });

    await createAudit(tx, {
      workspaceId,
      membershipId: actorMembershipId,
      actorUserId,
      action: "CREATE",
      entityId: transaction.id,
      reason: input.reason ?? null,
      newValues: {
        type: "CONSUMPTION",
        residentMembershipId: input.membershipId,
        session: input.session,
        plannedBowls,
        actualBowls,
        discrepancy: isDiscrepancy,
        mealPlanStatus: mealPlan.status,
        mealEnabled,
      },
    });

    return {
      ...serializeRiceTransaction(transaction),
      discrepancy: isDiscrepancy,
      mealWasOff: !mealEnabled,
    };
  });
}

export async function createRiceAdjustment({
  workspaceId,
  cycleId,
  transactionId,
  actorUserId,
  actorMembershipId,
  isHistoricalCorrection = false,
  input,
}) {
  return prisma.$transaction(async (tx) => {
    const cycle = await getCycle(tx, workspaceId, cycleId);
    assertCycleAllowsAdjustment(cycle, isHistoricalCorrection);
    const original = await tx.riceTransaction.findFirst({
      where: {
        id: transactionId,
        workspaceId,
        cycleId,
      },
    });

    if (!original) {
      throw new HttpError(404, "Rice transaction not found.");
    }

    assertDateInsideCycle(original.transactionDate, cycle);

    if (original.type === "ADJUSTMENT") {
      throw new HttpError(
        400,
        "An adjustment transaction cannot be adjusted directly. Correct the original transaction.",
      );
    }

    if (!["DEPOSIT", "CONSUMPTION"].includes(original.type)) {
      throw new HttpError(
        400,
        "This transaction type cannot be corrected here.",
      );
    }

    if (original.originalTransactionId) {
      throw new HttpError(400, "This record is already an adjustment.");
    }

    if (
      original.type === "DEPOSIT" &&
      Number(input.correctedSignedBowls) <= 0
    ) {
      throw new HttpError(400, "A corrected deposit must be positive.");
    }

    if (
      original.type === "CONSUMPTION" &&
      Number(input.correctedSignedBowls) >= 0
    ) {
      throw new HttpError(400, "A corrected consumption must be negative.");
    }

    const previousAdjustments = await tx.riceTransaction.findMany({
      where: {
        workspaceId,
        cycleId,
        originalTransactionId: original.id,
      },
      select: {
        signedBowls: true,
      },
    });

    const previousEffectiveAmount = previousAdjustments.reduce(
      (sum, item) => sum + toHundredths(item.signedBowls.toString()),
      toHundredths(original.signedBowls.toString()),
    );

    const correctedAmount = toHundredths(input.correctedSignedBowls);
    const difference = correctedAmount - previousEffectiveAmount;

    if (difference === 0n) {
      throw new HttpError(400, "The corrected amount is unchanged.");
    }

    const adjustment = await tx.riceTransaction.create({
      data: {
        workspaceId,
        cycleId,
        membershipId: original.membershipId,
        type: "ADJUSTMENT",
        signedBowls: fromHundredths(difference),
        transactionDate: original.transactionDate,
        session: original.session,
        originalTransactionId: original.id,
        correctionReason: input.reason,
        description: `Correction for rice transaction ${original.id}`,
        actorUserId,
      },
    });

    await createAudit(tx, {
      workspaceId,
      membershipId: actorMembershipId,
      actorUserId,
      action: "ADJUST",
      entityId: adjustment.id,
      reason: input.reason,
      oldValues: {
        originalSignedBowls: original.signedBowls.toString(),
        previousEffectiveAmount: fromHundredths(previousEffectiveAmount),
      },
      newValues: {
        correctedSignedBowls: input.correctedSignedBowls,
        adjustmentSignedBowls: fromHundredths(difference),
        originalTransactionId: original.id,
        historicalCorrection: isHistoricalCorrection,
      },
    });

    await createNotifications({
      tx,
      workspaceId,
      membershipIds: [original.membershipId],
      title: "Rice account adjusted",
      message: `A correction has been made to your rice transaction. Reason: ${input.reason}`,
      includeLeft: true,
    });

    return serializeRiceTransaction(adjustment);
  });
}

export async function updateResidentRiceStatus({
  workspaceId,
  cycleId,
  membershipId,
  actorUserId,
  actorMembershipId,
  input,
}) {
  const date = parseRiceDate(input.transactionDate);

  return prisma.$transaction(async (tx) => {
    const cycle = await getCycle(tx, workspaceId, cycleId);
    assertCycleOpen(cycle);
    assertDateInsideCycle(date, cycle);

    await getEligibleMembership(tx, workspaceId, membershipId, date);

    const balance = await calculateBalance(
      tx,
      workspaceId,
      cycleId,
      membershipId,
    );

    const finalStatus = balance < 0n ? "OWED" : input.status;

    // A zero-quantity status record preserves the rice ledger's history.
    const transaction = await tx.riceTransaction.create({
      data: {
        workspaceId,
        cycleId,
        membershipId,
        type: "ADJUSTMENT",
        signedBowls: "0.00",
        riceStatus: finalStatus,
        transactionDate: date,
        description: input.description ?? "Rice status update",
        correctionReason:
          balance < 0n
            ? "Automatically set to OWED because the resident has a negative rice balance."
            : null,
        actorUserId,
      },
    });

    await createAudit(tx, {
      workspaceId,
      membershipId: actorMembershipId,
      actorUserId,
      action: "UPDATE",
      entityId: transaction.id,
      newValues: {
        requestedStatus: input.status,
        appliedStatus: finalStatus,
        balanceBowls: fromHundredths(balance),
      },
    });

    await createNotifications({
      tx,
      workspaceId,
      membershipIds: [membershipId],
      title: "Rice status updated",
      message: `Your rice account status has been updated to ${finalStatus}.`,
      includeLeft: true,
    });

    return {
      ...serializeRiceTransaction(transaction),
      appliedStatus: finalStatus,
      balanceBowls: fromHundredths(balance),
    };
  });
}

export async function getRiceOverview({ workspaceId, cycleId }) {
  return prisma.$transaction(async (tx) => {
    const cycle = await getCycle(tx, workspaceId, cycleId);

    const workspace = await tx.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        riceLowThresholdBowls: true,
      },
    });

    if (!workspace) {
      throw new HttpError(404, "Workspace not found.");
    }

    const threshold = toHundredths(workspace.riceLowThresholdBowls.toString());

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
      orderBy: {
        createdAt: "asc",
      },
    });

    const residents = [];

    for (const membership of memberships) {
      const balance = await calculateBalance(
        tx,
        workspaceId,
        cycleId,
        membership.id,
      );

      let riceStatus;

      if (balance < 0n) {
        riceStatus = "OWED";
      } else if (balance <= threshold) {
        riceStatus = "LOW";
      } else {
        riceStatus = "SUFFICIENT";
      }

      const balanceBowls = fromHundredths(balance);

      residents.push({
        membershipId: membership.id,
        user: membership.user,
        membershipStatus: membership.status,
        balanceBowls,
        balanceKg: (Number(balanceBowls) / 4).toFixed(3),
        riceStatus,
      });
    }

    const transactions = await tx.riceTransaction.findMany({
      where: {
        workspaceId,
        cycleId,
      },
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
        originalTransaction: {
          select: {
            id: true,
            type: true,
            signedBowls: true,
          },
        },
      },
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
    });

    const totalDeposited = transactions
      .filter((item) => item.type === "DEPOSIT")
      .reduce(
        (sum, item) => sum + toHundredths(item.signedBowls.toString()),
        0n,
      );

    const totalConsumed = transactions
      .filter((item) => item.type === "CONSUMPTION")
      .reduce(
        (sum, item) => sum + toHundredths(item.signedBowls.toString()),
        0n,
      );

    return {
      cycle: {
        id: cycle.id,
        year: cycle.year,
        month: cycle.month,
        status: cycle.status,
      },

      settings: {
        riceLowThresholdBowls: workspace.riceLowThresholdBowls.toString(),
      },

      summary: {
        totalDepositedBowls: fromHundredths(totalDeposited),
        totalConsumedBowls: fromHundredths(-totalConsumed),
        netTransactionBowls: fromHundredths(
          transactions.reduce(
            (sum, item) => sum + toHundredths(item.signedBowls.toString()),
            0n,
          ),
        ),
      },

      residents,

      transactions: transactions.map((item) => ({
        ...serializeRiceTransaction(item),
        resident: item.membership.user,
        originalTransaction: item.originalTransaction
          ? {
              ...item.originalTransaction,
              signedBowls: String(item.originalTransaction.signedBowls),
            }
          : null,
      })),
    };
  });
}
