import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";
import {
  assertDateInsideCycle,
  fromPaisa,
  parseFinanceDate,
  serializeMarketEntry,
  serializeMoneyTransaction,
  toPaisa,
} from "./finance.utils.js";

import { createNotifications } from "../notifications/notification.service.js";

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
    throw new HttpError(409, "This monthly cycle is not open.");
  }
}

async function createAudit(
  tx,
  {
    workspaceId,
    membershipId,
    actorUserId,
    action,
    entityType,
    entityId,
    oldValues,
    newValues,
    reason,
  },
) {
  return tx.auditLog.create({
    data: {
      workspaceId,
      membershipId,
      actorUserId,
      action,
      entityType,
      entityId,
      oldValues,
      newValues,
      reason,
    },
  });
}

async function assertResidentBelongsToWorkspace(tx, workspaceId, membershipId) {
  const membership = await tx.membership.findFirst({
    where: {
      id: membershipId,
      workspaceId,
      status: { in: ["ACTIVE", "LEFT"] },
    },
  });

  if (!membership) {
    throw new HttpError(404, "Resident membership not found.");
  }

  return membership;
}

// --------------------------------------------------
// MARKET ENTRIES
// --------------------------------------------------

export async function createMarketEntry({
  workspaceId,
  cycleId,
  actorUserId,
  actorMembershipId,
  data,
}) {
  const purchaseDate = parseFinanceDate(data.purchaseDate);

  return prisma.$transaction(
    async (tx) => {
      const cycle = await getCycle(tx, workspaceId, cycleId);

      assertCycleOpen(cycle);
      assertDateInsideCycle(purchaseDate, cycle);

      const entry = await tx.marketEntry.create({
        data: {
          workspaceId,
          cycleId,
          title: data.title,
          description: data.description,
          amount: data.amount,
          purchaseDate,
          receiptFileId: data.receiptFileId,
          createdById: actorUserId,
        },
      });

      await createAudit(tx, {
        workspaceId,
        membershipId: actorMembershipId,
        actorUserId,
        action: "CREATE",
        entityType: "MARKET_ENTRY",
        entityId: entry.id,
        newValues: {
          title: entry.title,
          amount: entry.amount.toString(),
          purchaseDate: data.purchaseDate,
          description: entry.description,
        },
      });

      return serializeMarketEntry(entry);
    },
    {
      isolationLevel: "Serializable",
    },
  );
}

export async function getMarketEntries({ workspaceId, cycleId }) {
  const cycle = await getCycle(prisma, workspaceId, cycleId);

  const entries = await prisma.marketEntry.findMany({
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

  const effectiveEntries = entries.map((entry) => {
    const latest = entry.corrections[0];

    if (!latest) {
      return entry;
    }

    return {
      ...entry,
      title: latest.title,
      description: latest.description,
      amount: latest.amount,
      purchaseDate: latest.purchaseDate,
      receiptFileId: latest.receiptFileId,
      correctionRevision: latest.revision,
      correctionReason: latest.reason,
      correctedAt: latest.createdAt,
    };
  });

  effectiveEntries.sort(
    (a, b) =>
      b.purchaseDate.getTime() - a.purchaseDate.getTime() ||
      b.createdAt.getTime() - a.createdAt.getTime(),
  );

  const total = effectiveEntries.reduce(
    (sum, entry) => sum + toPaisa(entry.amount.toString()),
    0n,
  );

  return {
    cycle: {
      id: cycle.id,
      year: cycle.year,
      month: cycle.month,
      status: cycle.status,
    },
    totalMarketExpense: fromPaisa(total),
    count: effectiveEntries.length,
    entries: effectiveEntries.map(serializeMarketEntry),
  };
}

// --------------------------------------------------
// MONEY TRANSACTIONS
// --------------------------------------------------

export async function createMoneyTransaction({
  workspaceId,
  cycleId,
  actorUserId,
  actorMembershipId,
  data,
}) {
  const transactionDate = parseFinanceDate(data.transactionDate);
  const amountPaisa = toPaisa(data.amount);

  const signedPaisa = data.type === "DEPOSIT" ? amountPaisa : -amountPaisa;

  return prisma.$transaction(
    async (tx) => {
      const cycle = await getCycle(tx, workspaceId, cycleId);

      assertCycleOpen(cycle);
      assertDateInsideCycle(transactionDate, cycle);

      await assertResidentBelongsToWorkspace(
        tx,
        workspaceId,
        data.membershipId,
      );

      const transaction = await tx.moneyTransaction.create({
        data: {
          workspaceId,
          cycleId,
          membershipId: data.membershipId,
          type: data.type,
          signedAmount: fromPaisa(signedPaisa),
          transactionDate,
          description: data.description,
          actorUserId,
          proofFileId: data.proofFileId,
        },
      });

      await createAudit(tx, {
        workspaceId,
        membershipId: actorMembershipId,
        actorUserId,
        action: "CREATE",
        entityType: "MONEY_TRANSACTION",
        entityId: transaction.id,
        newValues: {
          residentMembershipId: data.membershipId,
          type: data.type,
          signedAmount: fromPaisa(signedPaisa),
          transactionDate: data.transactionDate,
          description: data.description,
        },
      });

      await createNotifications({
        tx,
        workspaceId,
        membershipIds: [data.membershipId],
        title: "Account transaction recorded",
        message: `A ${data.type.toLowerCase().replaceAll("_", " ")} transaction of ৳${data.amount} has been recorded in your hostel account.`,
        includeLeft: true,
      });

      return serializeMoneyTransaction(transaction);
    },
    {
      isolationLevel: "Serializable",
    },
  );
}

export async function getMoneyLedger({ workspaceId, cycleId }) {
  const cycle = await getCycle(prisma, workspaceId, cycleId);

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
    },
    orderBy: {
      createdAt: "asc",
    },
  });

  const transactions = await prisma.moneyTransaction.findMany({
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
    },
    orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
  });

  const balances = new Map(
    memberships.map((membership) => [membership.id, 0n]),
  );

  for (const transaction of transactions) {
    const current = balances.get(transaction.membershipId) ?? 0n;

    balances.set(
      transaction.membershipId,
      current + toPaisa(transaction.signedAmount.toString()),
    );
  }

  return {
    cycle: {
      id: cycle.id,
      year: cycle.year,
      month: cycle.month,
      status: cycle.status,
    },
    residents: memberships.map((membership) => ({
      membershipId: membership.id,
      user: membership.user,
      cycleNetBalance: fromPaisa(balances.get(membership.id) ?? 0n),
    })),
    transactions: transactions.map((transaction) => ({
      ...serializeMoneyTransaction(transaction),
      resident: transaction.membership.user,
    })),
  };
}

// --------------------------------------------------
// APPEND-ONLY MONEY CORRECTIONS
// --------------------------------------------------

export async function createMoneyAdjustment({
  workspaceId,
  cycleId,
  transactionId,
  actorUserId,
  actorMembershipId,
  data,
}) {
  const transactionDate = parseFinanceDate(data.transactionDate);
  const adjustmentPaisa = toPaisa(data.signedAmount);

  return prisma.$transaction(
    async (tx) => {
      const cycle = await getCycle(tx, workspaceId, cycleId);

      assertCycleOpen(cycle);
      assertDateInsideCycle(transactionDate, cycle);

      const original = await tx.moneyTransaction.findFirst({
        where: {
          id: transactionId,
          workspaceId,
          cycleId,
        },
      });

      if (!original) {
        throw new HttpError(404, "Original money transaction not found.");
      }

      if (original.originalTransactionId) {
        throw new HttpError(
          400,
          "An adjustment cannot be used as the original transaction.",
        );
      }

      if (!["DEPOSIT", "WITHDRAWAL", "REFUND"].includes(original.type)) {
        throw new HttpError(
          400,
          "This transaction type cannot be adjusted through this endpoint.",
        );
      }

      const adjustment = await tx.moneyTransaction.create({
        data: {
          workspaceId,
          cycleId,
          membershipId: original.membershipId,
          type: "ADJUSTMENT",
          signedAmount: fromPaisa(adjustmentPaisa),
          transactionDate,
          description: `Adjustment for transaction ${original.id}`,
          originalTransactionId: original.id,
          correctionReason: data.reason,
          actorUserId,
        },
      });

      await createAudit(tx, {
        workspaceId,
        membershipId: actorMembershipId,
        actorUserId,
        action: "ADJUST",
        entityType: "MONEY_TRANSACTION",
        entityId: original.id,
        oldValues: {
          originalTransactionId: original.id,
          originalSignedAmount: original.signedAmount.toString(),
        },
        newValues: {
          adjustmentTransactionId: adjustment.id,
          adjustmentSignedAmount: adjustment.signedAmount.toString(),
          reason: data.reason,
        },
        reason: data.reason,
      });

      return {
        original: serializeMoneyTransaction(original),
        adjustment: serializeMoneyTransaction(adjustment),
      };
    },
    {
      isolationLevel: "Serializable",
    },
  );
}

export async function updateMarketEntry({
  workspaceId,
  cycleId,
  entryId,
  actorUserId,
  actorMembershipId,
  data,
}) {
  const purchaseDate = data.purchaseDate
    ? parseFinanceDate(data.purchaseDate)
    : undefined;

  return prisma.$transaction(
    async (tx) => {
      const cycle = await getCycle(tx, workspaceId, cycleId);
      assertCycleOpen(cycle);

      if (purchaseDate) {
        assertDateInsideCycle(purchaseDate, cycle);
      }

      const existing = await tx.marketEntry.findFirst({
        where: {
          id: entryId,
          workspaceId,
          cycleId,
        },
      });

      if (!existing) {
        throw new HttpError(404, "Market entry not found.");
      }

      const updated = await tx.marketEntry.update({
        where: { id: existing.id },
        data: {
          ...(data.title !== undefined && { title: data.title }),
          ...(data.description !== undefined && {
            description: data.description,
          }),
          ...(data.amount !== undefined && { amount: data.amount }),
          ...(purchaseDate !== undefined && { purchaseDate }),
          ...(data.receiptFileId !== undefined && {
            receiptFileId: data.receiptFileId,
          }),
        },
      });

      await createAudit(tx, {
        workspaceId,
        membershipId: actorMembershipId,
        actorUserId,
        action: "UPDATE",
        entityType: "MARKET_ENTRY",
        entityId: existing.id,
        oldValues: {
          title: existing.title,
          description: existing.description ?? null,
          amount: existing.amount.toString(),
          purchaseDate: existing.purchaseDate.toISOString(),
          receiptFileId: existing.receiptFileId ?? null,
        },
        newValues: {
          title: updated.title,
          description: updated.description ?? null,
          amount: updated.amount.toString(),
          purchaseDate: updated.purchaseDate.toISOString(),
          receiptFileId: updated.receiptFileId ?? null,
        },
      });

      return serializeMarketEntry(updated);
    },
    {
      isolationLevel: "Serializable",
    },
  );
}

// --------------------------------------------------
// HISTORICAL MARKET ENTRY CORRECTIONS
// --------------------------------------------------

export async function correctHistoricalMarketEntry({
  workspaceId,
  cycleId,
  entryId,
  actorUserId,
  actorMembershipId,
  data,
}) {
  const purchaseDate =
    data.purchaseDate !== undefined
      ? parseFinanceDate(data.purchaseDate)
      : undefined;

  return prisma.$transaction(
    async (tx) => {
      const cycle = await getCycle(tx, workspaceId, cycleId);

      if (cycle.status !== "REOPENED") {
        throw new HttpError(
          409,
          "Historical corrections are only allowed in a reopened cycle.",
        );
      }

      const existing = await tx.marketEntry.findFirst({
        where: {
          id: entryId,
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

      if (!existing) {
        throw new HttpError(404, "Market entry not found.");
      }

      const latestCorrection = existing.corrections[0] ?? null;

      const current = latestCorrection
        ? {
            title: latestCorrection.title,
            description: latestCorrection.description,
            amount: latestCorrection.amount,
            purchaseDate: latestCorrection.purchaseDate,
            receiptFileId: latestCorrection.receiptFileId,
          }
        : {
            title: existing.title,
            description: existing.description,
            amount: existing.amount,
            purchaseDate: existing.purchaseDate,
            receiptFileId: existing.receiptFileId,
          };

      const next = {
        title: data.title ?? current.title,
        description:
          data.description !== undefined
            ? data.description
            : current.description,
        amount: data.amount ?? current.amount,
        purchaseDate: purchaseDate ?? current.purchaseDate,
        receiptFileId:
          data.receiptFileId !== undefined
            ? data.receiptFileId
            : current.receiptFileId,
      };

      assertDateInsideCycle(next.purchaseDate, cycle);

      const revision = (latestCorrection?.revision ?? 0) + 1;

      const correction = await tx.marketEntryCorrection.create({
        data: {
          workspaceId,
          cycleId,
          marketEntryId: existing.id,
          revision,
          title: next.title,
          description: next.description,
          amount: next.amount,
          purchaseDate: next.purchaseDate,
          receiptFileId: next.receiptFileId,
          reason: data.reason,
          actorUserId,
        },
      });

      await createAudit(tx, {
        workspaceId,
        membershipId: actorMembershipId,
        actorUserId,
        action: "ADJUST",
        entityType: "MARKET_ENTRY",
        entityId: existing.id,
        oldValues: {
          title: current.title,
          description: current.description ?? null,
          amount: current.amount.toString(),
          purchaseDate: current.purchaseDate.toISOString(),
          receiptFileId: current.receiptFileId ?? null,
        },
        newValues: {
          title: next.title,
          description: next.description ?? null,
          amount: next.amount.toString(),
          purchaseDate: next.purchaseDate.toISOString(),
          receiptFileId: next.receiptFileId ?? null,
          revision,
        },
        reason: data.reason,
      });

      return {
        original: serializeMarketEntry(existing),
        correction: {
          id: correction.id,
          revision: correction.revision,
          title: correction.title,
          description: correction.description,
          amount: correction.amount.toString(),
          purchaseDate: correction.purchaseDate,
          receiptFileId: correction.receiptFileId,
          reason: correction.reason,
          actorUserId: correction.actorUserId,
          createdAt: correction.createdAt,
        },
      };
    },
    {
      isolationLevel: "Serializable",
    },
  );
}
