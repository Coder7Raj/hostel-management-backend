import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";

import {
  fromBowlUnits,
  fromMinorUnits,
  parseSettlementDate,
  roundMoney,
  serializeSettlement,
  toBowlUnits,
  toMinorUnits,
} from "./settlement.utils.js";

import { createNotifications } from "../notifications/notification.service.js";

async function getCycle(tx, workspaceId, cycleId) {
  const cycle = await tx.monthlyCycle.findFirst({
    where: { id: cycleId, workspaceId },
  });

  if (!cycle) {
    throw new HttpError(404, "Monthly cycle not found.");
  }

  if (cycle.status !== "OPEN") {
    throw new HttpError(409, "Settlements require an OPEN monthly cycle.");
  }

  return cycle;
}

function assertDateInsideCycle(date, cycle) {
  if (date < cycle.startsAt || date >= cycle.endsAt) {
    throw new HttpError(400, "Settlement date is outside the selected cycle.");
  }
}

async function getResident(tx, workspaceId, membershipId) {
  const membership = await tx.membership.findFirst({
    where: {
      id: membershipId,
      workspaceId,
      status: { in: ["ACTIVE", "LEFT"] },
    },
    include: {
      user: {
        select: { id: true, name: true, email: true },
      },
    },
  });

  if (!membership) {
    throw new HttpError(404, "Resident membership not found.");
  }

  if (!membership.officialLeavingDate || !membership.lastMealDate) {
    throw new HttpError(
      400,
      "Record the official leaving date and last meal date before settlement.",
    );
  }

  if (membership.lastMealDate > membership.officialLeavingDate) {
    throw new HttpError(
      400,
      "Last meal date cannot be after the official leaving date.",
    );
  }

  return membership;
}

/*
 * Balance calculation:
 * - Use the selected cycle's opening snapshot when available.
 * - Otherwise use the latest previous closing snapshot.
 * - If no snapshot exists, use all recorded transactions through this cycle.
 *
 * This avoids adding historical transactions twice after snapshots exist.
 */
async function calculateResidentBalances(tx, workspaceId, cycle, membershipId) {
  const currentSnapshot = await tx.monthlyAccountSnapshot.findUnique({
    where: {
      cycleId_membershipId: {
        cycleId: cycle.id,
        membershipId,
      },
    },
  });

  let openingMoney = 0n;
  let openingRice = 0n;
  let transactionCycleFilter;

  if (currentSnapshot) {
    openingMoney = toMinorUnits(currentSnapshot.openingMoneyBalance);
    openingRice = toBowlUnits(currentSnapshot.openingRiceBowls);

    transactionCycleFilter = { id: cycle.id };
  } else {
    const previousSnapshots = await tx.monthlyAccountSnapshot.findMany({
      where: { membershipId },
      include: {
        cycle: {
          select: { id: true, startsAt: true },
        },
      },
    });

    const previousSnapshot = previousSnapshots
      .filter((item) => item.cycle.startsAt < cycle.startsAt)
      .sort(
        (a, b) => b.cycle.startsAt.getTime() - a.cycle.startsAt.getTime(),
      )[0];

    if (previousSnapshot) {
      openingMoney = toMinorUnits(previousSnapshot.closingMoneyBalance);
      openingRice = toBowlUnits(previousSnapshot.closingRiceBowls);

      transactionCycleFilter = {
        startsAt: {
          gt: previousSnapshot.cycle.startsAt,
          lte: cycle.startsAt,
        },
      };
    } else {
      transactionCycleFilter = {
        startsAt: { lte: cycle.startsAt },
      };
    }
  }

  const [moneyTransactions, riceTransactions] = await Promise.all([
    tx.moneyTransaction.findMany({
      where: {
        workspaceId,
        membershipId,
        cycle: transactionCycleFilter,
      },
      select: {
        signedAmount: true,
        description: true,
      },
    }),
    tx.riceTransaction.findMany({
      where: {
        workspaceId,
        membershipId,
        cycle: transactionCycleFilter,
      },
      select: { signedBowls: true },
    }),
  ]);

  const accountMoneyTransactions = moneyTransactions.filter(
    (item) => !item.description?.startsWith("RICE_CASH_SETTLEMENT:"),
  );

  const moneyBalance = accountMoneyTransactions.reduce(
    (sum, item) => sum + toMinorUnits(item.signedAmount),
    openingMoney,
  );

  const riceBalance = riceTransactions.reduce(
    (sum, item) => sum + toBowlUnits(item.signedBowls),
    openingRice,
  );

  return { moneyBalance, riceBalance };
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
      entityType: "RESIDENT_SETTLEMENT",
      entityId,
      oldValues,
      newValues,
      reason,
    },
  });
}

export async function prepareResidentSettlement({
  workspaceId,
  cycleId,
  membershipId,
  actorUserId,
  actorMembershipId,
}) {
  return prisma.$transaction(async (tx) => {
    const cycle = await getCycle(tx, workspaceId, cycleId);
    const membership = await getResident(tx, workspaceId, membershipId);

    const { moneyBalance, riceBalance } = await calculateResidentBalances(
      tx,
      workspaceId,
      cycle,
      membershipId,
    );

    const existing = await tx.residentSettlement.findFirst({
      where: {
        workspaceId,
        cycleId,
        membershipId,
        status: { in: ["PENDING", "IN_PROGRESS"] },
      },
    });

    if (existing) {
      const settlement = await tx.residentSettlement.update({
        where: { id: existing.id },
        data: {
          status: "PENDING",
          moneyBalance: fromMinorUnits(moneyBalance),
          riceBalanceBowls: fromBowlUnits(riceBalance),
          riceMethod: null,
          riceQuantityKg: null,
          ricePricePerKg: null,
          riceCashAmount: null,
          moneySettledAmount: null,
          riceSettledBowls: null,
          notes: null,
          proofFileId: null,
        },
        include: {
          membership: { include: { user: true } },
        },
      });

      return {
        settlement: serializeSettlement(settlement),
        resident: membership.user,
      };
    }

    const settlement = await tx.residentSettlement.create({
      data: {
        workspaceId,
        cycleId,
        membershipId,
        status: "PENDING",
        moneyBalance: fromMinorUnits(moneyBalance),
        riceBalanceBowls: fromBowlUnits(riceBalance),
      },
      include: {
        membership: { include: { user: true } },
      },
    });

    await createAudit(tx, {
      workspaceId,
      membershipId: actorMembershipId,
      actorUserId,
      action: "CREATE",
      entityId: settlement.id,
      newValues: {
        moneyBalance: fromMinorUnits(moneyBalance),
        riceBalanceBowls: fromBowlUnits(riceBalance),
      },
    });

    return {
      settlement: serializeSettlement(settlement),
      resident: membership.user,
    };
  });
}

export async function configureResidentSettlement({
  workspaceId,
  cycleId,
  settlementId,
  actorUserId,
  actorMembershipId,
  input,
}) {
  return prisma.$transaction(async (tx) => {
    await getCycle(tx, workspaceId, cycleId);

    const settlement = await tx.residentSettlement.findFirst({
      where: {
        id: settlementId,
        workspaceId,
        cycleId,
      },
    });

    if (!settlement) {
      throw new HttpError(404, "Settlement not found.");
    }

    if (settlement.status !== "PENDING") {
      throw new HttpError(409, "Only pending settlements can be configured.");
    }

    const riceBalance = toBowlUnits(settlement.riceBalanceBowls);
    const absoluteRice = riceBalance < 0n ? -riceBalance : riceBalance;

    const settledRice =
      input.riceMethod === "PHYSICAL"
        ? toBowlUnits(input.riceSettledBowls)
        : absoluteRice;

    if (settledRice !== absoluteRice) {
      throw new HttpError(
        400,
        "The actual rice settlement quantity must exactly match the resident's outstanding rice balance.",
      );
    }

    const quantityKg = Number(fromBowlUnits(settledRice)) / 4;
    const quantityKgString = quantityKg.toFixed(3);

    let riceCashAmount = null;
    let ricePricePerKg = null;

    if (input.riceMethod === "CASH") {
      ricePricePerKg = input.ricePricePerKg;
      riceCashAmount = roundMoney(quantityKg * Number(input.ricePricePerKg));
    }

    const updated = await tx.residentSettlement.update({
      where: { id: settlement.id },
      data: {
        status: "IN_PROGRESS",
        riceMethod: input.riceMethod,
        riceQuantityKg: quantityKgString,
        ricePricePerKg,
        riceCashAmount,
        moneySettledAmount: fromMinorUnits(
          (() => {
            const amount = toMinorUnits(settlement.moneyBalance);
            return amount < 0n ? -amount : amount;
          })(),
        ),
        riceSettledBowls: fromBowlUnits(settledRice),
        notes: input.notes ?? null,
      },
    });

    await createAudit(tx, {
      workspaceId,
      membershipId: actorMembershipId,
      actorUserId,
      action: "UPDATE",
      entityId: settlement.id,
      oldValues: { status: "PENDING" },
      newValues: {
        status: "IN_PROGRESS",
        riceMethod: input.riceMethod,
        riceQuantityKg: quantityKgString,
        ricePricePerKg,
        riceCashAmount,
      },
    });

    return serializeSettlement(updated);
  });
}

export async function confirmResidentSettlement({
  workspaceId,
  cycleId,
  settlementId,
  actorUserId,
  actorMembershipId,
  input,
}) {
  const transactionDate = parseSettlementDate(input.transactionDate);

  return prisma.$transaction(
    async (tx) => {
      const cycle = await getCycle(tx, workspaceId, cycleId);
      assertDateInsideCycle(transactionDate, cycle);

      const settlement = await tx.residentSettlement.findFirst({
        where: {
          id: settlementId,
          workspaceId,
          cycleId,
        },
        include: {
          membership: {
            include: { user: true },
          },
        },
      });

      if (!settlement) {
        throw new HttpError(404, "Settlement not found.");
      }

      if (settlement.status !== "IN_PROGRESS") {
        throw new HttpError(
          409,
          "Configure the settlement before confirming it.",
        );
      }

      if (!settlement.riceMethod) {
        throw new HttpError(400, "Choose a rice settlement method first.");
      }

      const membership = await getResident(
        tx,
        workspaceId,
        settlement.membershipId,
      );

      // Recalculate immediately before confirmation to prevent stale balances.
      const current = await calculateResidentBalances(
        tx,
        workspaceId,
        cycle,
        settlement.membershipId,
      );

      const preparedMoney = toMinorUnits(settlement.moneyBalance);
      const preparedRice = toBowlUnits(settlement.riceBalanceBowls);

      if (
        current.moneyBalance !== preparedMoney ||
        current.riceBalance !== preparedRice
      ) {
        throw new HttpError(
          409,
          "Resident balances changed after preparation. Prepare the settlement again.",
        );
      }

      if (input.proofFileId) {
        const proof = await tx.attachment.findFirst({
          where: {
            id: input.proofFileId,
            workspaceId,
            category: "SETTLEMENT_PROOF",
          },
        });

        if (!proof) {
          throw new HttpError(
            400,
            "Settlement proof attachment was not found in this workspace.",
          );
        }
      }

      const moneyBalance = preparedMoney;
      const riceBalance = preparedRice;

      // Positive money balance: hostel owes resident -> refund/debit resident ledger.
      // Negative money balance: resident owes hostel -> collection/credit ledger.
      if (moneyBalance !== 0n) {
        await tx.moneyTransaction.create({
          data: {
            workspaceId,
            cycleId,
            membershipId: settlement.membershipId,
            type: "SETTLEMENT",
            signedAmount: fromMinorUnits(-moneyBalance),
            transactionDate,
            description: "Final resident money settlement",
            actorUserId,
            proofFileId: input.proofFileId,
          },
        });
      }

      // Positive rice balance: hostel owes resident rice.
      // Negative rice balance: resident owes rice to the hostel.
      if (riceBalance !== 0n) {
        await tx.riceTransaction.create({
          data: {
            workspaceId,
            cycleId,
            membershipId: settlement.membershipId,
            type: "SETTLEMENT",
            signedBowls: fromBowlUnits(-riceBalance),
            transactionDate,
            description: `Rice ${settlement.riceMethod.toLowerCase()} settlement`,
            actorUserId,
          },
        });
      }

      // Cash rice settlement also creates a money ledger entry.
      if (
        settlement.riceMethod === "CASH" &&
        settlement.riceCashAmount &&
        Number(settlement.riceCashAmount) > 0
      ) {
        const cashAmount = toMinorUnits(settlement.riceCashAmount);

        // Positive rice balance means hostel pays resident.
        const signedCash = riceBalance > 0n ? -cashAmount : cashAmount;

        await tx.moneyTransaction.create({
          data: {
            workspaceId,
            cycleId,
            membershipId: settlement.membershipId,
            type: "SETTLEMENT",
            signedAmount: fromMinorUnits(signedCash),
            transactionDate,
            description: `RICE_CASH_SETTLEMENT: ${settlement.riceQuantityKg} kg at ৳${settlement.ricePricePerKg}/kg`,
            actorUserId,
            proofFileId: input.proofFileId,
          },
        });
      }

      const updated = await tx.residentSettlement.update({
        where: { id: settlement.id },
        data: {
          status: "COMPLETED",
          confirmedById: actorUserId,
          confirmedAt: new Date(),
          proofFileId: input.proofFileId ?? null,
          notes: input.notes ?? settlement.notes,
        },
        include: {
          membership: {
            include: { user: true },
          },
        },
      });

      await tx.membership.update({
        where: { id: membership.id },
        data: {
          status: "LEFT",
          leftAt: transactionDate,
        },
      });

      await createAudit(tx, {
        workspaceId,
        membershipId: actorMembershipId,
        actorUserId,
        action: "SETTLE",
        entityId: settlement.id,
        oldValues: {
          status: settlement.status,
          moneyBalance: settlement.moneyBalance.toString(),
          riceBalanceBowls: settlement.riceBalanceBowls.toString(),
        },
        newValues: {
          status: "COMPLETED",
          riceMethod: settlement.riceMethod,
          riceQuantityKg: settlement.riceQuantityKg?.toString() ?? null,
          ricePricePerKg: settlement.ricePricePerKg?.toString() ?? null,
          riceCashAmount: settlement.riceCashAmount?.toString() ?? null,
          moneySettledAmount: settlement.moneySettledAmount?.toString() ?? null,
          riceSettledBowls: settlement.riceSettledBowls?.toString() ?? null,
        },
        reason: input.notes ?? null,
      });

      await createNotifications({
        tx,
        workspaceId,
        membershipIds: [settlement.membershipId],
        title: "Resident settlement completed",
        message:
          "Your final hostel settlement has been completed. Your membership is now marked as LEFT.",
        includeLeft: true,
      });

      return serializeSettlement(updated);
    },
    {
      isolationLevel: "Serializable",
    },
  );
}

export async function listResidentSettlements({ workspaceId, cycleId }) {
  const settlements = await prisma.residentSettlement.findMany({
    where: { workspaceId, cycleId },
    include: {
      membership: {
        include: {
          user: {
            select: { id: true, name: true, email: true },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return settlements.map((item) => ({
    ...serializeSettlement(item),
    resident: item.membership.user,
  }));
}
