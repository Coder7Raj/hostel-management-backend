import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";
import {
  allocatePaisaEqually,
  assertExpenseDateInsideCycle,
  fromPaisa,
  parseExpenseDate,
  serializeExpense,
  toPaisa,
} from "./expense.utils.js";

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

async function getEligibleResidents(tx, workspaceId, cycle) {
  const memberships = await tx.membership.findMany({
    where: {
      workspaceId,
      status: {
        in: ["ACTIVE", "LEFT"],
      },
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

  return memberships.filter((membership) => {
    // Prefer official dates. Fall back to recorded membership dates.
    const joiningDate =
      membership.officialJoiningDate ??
      membership.joinedAt ??
      membership.createdAt;

    const leavingDate = membership.officialLeavingDate ?? membership.leftAt;

    // The resident must have overlapped the monthly cycle.
    const joinedBeforeCycleEnded = joiningDate <= cycle.endsAt;
    const didNotLeaveBeforeCycleStarted =
      !leavingDate || leavingDate >= cycle.startsAt;

    return joinedBeforeCycleEnded && didNotLeaveBeforeCycleStarted;
  });
}

async function createAudit(
  tx,
  { workspaceId, membershipId, actorUserId, expense, allocations },
) {
  return tx.auditLog.create({
    data: {
      workspaceId,
      membershipId,
      actorUserId,
      action: "CREATE",
      entityType: "EXPENSE",
      entityId: expense.id,
      newValues: {
        category: expense.category,
        title: expense.title,
        totalAmount: expense.totalAmount.toString(),
        expenseDate: expense.expenseDate.toISOString(),
        allocationCount: allocations.length,
        allocations: allocations.map((allocation) => ({
          membershipId: allocation.membershipId,
          amount: allocation.amount,
        })),
      },
    },
  });
}

export async function createExpense({
  workspaceId,
  cycleId,
  actorUserId,
  actorMembershipId,
  data,
}) {
  const expenseDate = parseExpenseDate(data.expenseDate);
  const totalPaisa = toPaisa(data.totalAmount);

  return prisma.$transaction(
    async (tx) => {
      const cycle = await getCycle(tx, workspaceId, cycleId);

      assertCycleOpen(cycle);
      assertExpenseDateInsideCycle(expenseDate, cycle);

      const residents = await getEligibleResidents(tx, workspaceId, cycle);

      if (!residents.length) {
        throw new HttpError(
          409,
          "No residents were eligible for this monthly expense.",
        );
      }

      const residentById = new Map(
        residents.map((resident) => [resident.id, resident]),
      );

      const allocations = allocatePaisaEqually(
        totalPaisa,
        residents.map((resident) => resident.id),
      );

      const expense = await tx.expense.create({
        data: {
          workspaceId,
          cycleId,
          category: data.category,
          title: data.title,
          description: data.description,
          totalAmount: fromPaisa(totalPaisa),
          expenseDate,
          receiptFileId: data.receiptFileId,
          createdById: actorMembershipId,
        },
      });

      await tx.expenseAllocation.createMany({
        data: allocations.map((allocation) => {
          const resident = residentById.get(allocation.membershipId);

          return {
            expenseId: expense.id,
            membershipId: allocation.membershipId,
            amount: allocation.amount,
            eligibilitySnapshot: {
              membershipId: resident.id,
              userId: resident.userId,
              residentName: resident.user.name,
              membershipStatusAtAllocation: resident.status,
              officialJoiningDate:
                resident.officialJoiningDate?.toISOString() ?? null,
              firstRecordedJoiningDate:
                resident.joinedAt?.toISOString() ?? null,
              officialLeavingDate:
                resident.officialLeavingDate?.toISOString() ?? null,
              recordedLeavingDate: resident.leftAt?.toISOString() ?? null,
              eligibleBecause: "Membership overlapped the monthly cycle.",
              cycleId: cycle.id,
              cycleYear: cycle.year,
              cycleMonth: cycle.month,
            },
          };
        }),
      });

      // Expense allocations are debits to each resident's money account.
      // Zero-paisa allocations are retained in ExpenseAllocation but do not
      // create meaningless zero-value ledger transactions.
      const savedAllocations = await tx.expenseAllocation.findMany({
        where: { expenseId: expense.id },
        select: {
          id: true,
          membershipId: true,
          amount: true,
        },
      });

      const ledgerRows = savedAllocations
        .filter((allocation) => toPaisa(allocation.amount.toString()) > 0n)
        .map((allocation) => ({
          workspaceId,
          cycleId,
          membershipId: allocation.membershipId,
          expenseAllocationId: allocation.id,
          type: "EXPENSE_ALLOCATION",
          signedAmount: fromPaisa(-toPaisa(allocation.amount.toString())),
          transactionDate: expenseDate,
          description: `${data.category}: ${data.title}`,
          actorUserId,
        }));

      if (ledgerRows.length > 0) {
        await tx.moneyTransaction.createMany({
          data: ledgerRows,
        });
      }

      await createAudit(tx, {
        workspaceId,
        membershipId: actorMembershipId,
        actorUserId,
        expense,
        allocations,
      });

      const createdExpense = await tx.expense.findUnique({
        where: { id: expense.id },
        include: {
          allocations: {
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
            orderBy: {
              membershipId: "asc",
            },
          },
        },
      });

      return serializeExpense(createdExpense);
    },
    {
      isolationLevel: "Serializable",
    },
  );
}

export async function correctHistoricalExpense({
  workspaceId,
  cycleId,
  expenseId,
  actorUserId,
  actorMembershipId,
  data,
}) {
  const expenseDate =
    data.expenseDate !== undefined
      ? parseExpenseDate(data.expenseDate)
      : undefined;

  return prisma.$transaction(
    async (tx) => {
      const cycle = await getCycle(tx, workspaceId, cycleId);

      if (cycle.status !== "REOPENED") {
        throw new HttpError(
          409,
          "Historical expense corrections require a reopened cycle.",
        );
      }

      const existing = await tx.expense.findFirst({
        where: {
          id: expenseId,
          workspaceId,
          cycleId,
        },
        include: {
          allocations: {
            include: {
              ledgerTransactions: true,
            },
          },
          corrections: {
            orderBy: { revision: "desc" },
            take: 1,
            include: {
              allocations: {
                include: {
                  ledgerTransactions: true,
                },
              },
            },
          },
        },
      });

      if (!existing) {
        throw new HttpError(404, "Expense not found.");
      }

      const latestCorrection = existing.corrections[0] ?? null;

      const current = latestCorrection
        ? {
            category: latestCorrection.category,
            title: latestCorrection.title,
            description: latestCorrection.description,
            totalAmount: latestCorrection.totalAmount,
            expenseDate: latestCorrection.expenseDate,
            receiptFileId: latestCorrection.receiptFileId,
            allocations: latestCorrection.allocations,
          }
        : {
            category: existing.category,
            title: existing.title,
            description: existing.description,
            totalAmount: existing.totalAmount,
            expenseDate: existing.expenseDate,
            receiptFileId: existing.receiptFileId,
            allocations: existing.allocations,
          };

      const next = {
        category: data.category ?? current.category,
        title: data.title ?? current.title,
        description:
          data.description !== undefined
            ? data.description
            : current.description,
        totalAmount: data.totalAmount ?? current.totalAmount,
        expenseDate: expenseDate ?? current.expenseDate,
        receiptFileId:
          data.receiptFileId !== undefined
            ? data.receiptFileId
            : current.receiptFileId,
      };

      assertExpenseDateInsideCycle(next.expenseDate, cycle);

      if (current.allocations.length === 0) {
        throw new HttpError(
          409,
          "This expense has no allocation records and cannot be safely corrected.",
        );
      }

      // Validate every previous allocation before creating any reversal.
      // Positive allocations must have exactly one linked original debit.
      const allocationDebits = [];

      for (const allocation of current.allocations) {
        const allocationPaisa = toPaisa(allocation.amount.toString());

        const linkedDebits = allocation.ledgerTransactions.filter(
          (transaction) =>
            transaction.type === "EXPENSE_ALLOCATION" &&
            toPaisa(transaction.signedAmount.toString()) < 0n,
        );

        if (allocationPaisa > 0n && linkedDebits.length !== 1) {
          throw new HttpError(
            409,
            "An expense allocation has no unique linked ledger debit. Reconcile this legacy allocation before correcting the expense.",
          );
        }

        if (allocationPaisa === 0n && linkedDebits.length > 0) {
          throw new HttpError(
            409,
            "A zero-value allocation unexpectedly has a linked debit. Manual reconciliation is required.",
          );
        }

        if (linkedDebits.length === 1) {
          const debit = linkedDebits[0];

          if (toPaisa(debit.signedAmount.toString()) !== -allocationPaisa) {
            throw new HttpError(
              409,
              "The linked ledger debit does not match its allocation. Manual reconciliation is required.",
            );
          }

          allocationDebits.push({
            allocation,
            debit,
            amountPaisa: allocationPaisa,
          });
        }
      }

      const totalPaisa = toPaisa(next.totalAmount.toString());
      const memberCount = current.allocations.length;

      if (memberCount === 0) {
        throw new HttpError(
          409,
          "No eligible resident allocations are available.",
        );
      }

      // Distribute every paisa. Any remainder goes to the first
      // allocations in their existing stable order.
      const baseShare = totalPaisa / BigInt(memberCount);
      const remainder = totalPaisa % BigInt(memberCount);

      const correctedAllocations = current.allocations.map(
        (allocation, index) => ({
          membershipId: allocation.membershipId,
          eligibilitySnapshot: allocation.eligibilitySnapshot,
          amountPaisa: baseShare + (BigInt(index) < remainder ? 1n : 0n),
        }),
      );

      const revision = (latestCorrection?.revision ?? 0) + 1;

      const correction = await tx.expenseCorrection.create({
        data: {
          workspaceId,
          cycleId,
          expenseId: existing.id,
          revision,
          category: next.category,
          title: next.title,
          description: next.description,
          totalAmount: fromPaisa(totalPaisa),
          expenseDate: next.expenseDate,
          receiptFileId: next.receiptFileId,
          reason: data.reason,
          actorUserId,
        },
      });

      // Reverse each previous allocation debit.
      for (const item of allocationDebits) {
        await tx.moneyTransaction.create({
          data: {
            workspaceId,
            cycleId,
            membershipId: item.allocation.membershipId,
            type: "ADJUSTMENT",
            signedAmount: fromPaisa(item.amountPaisa),
            transactionDate: current.expenseDate,
            description: `Reversal of expense allocation: ${current.title}`,
            originalTransactionId: item.debit.id,
            correctionReason: data.reason,
            actorUserId,
          },
        });
      }

      // Store the new allocation snapshots.
      await tx.expenseCorrectionAllocation.createMany({
        data: correctedAllocations.map((allocation) => ({
          expenseCorrectionId: correction.id,
          membershipId: allocation.membershipId,
          amount: fromPaisa(allocation.amountPaisa),
          eligibilitySnapshot: allocation.eligibilitySnapshot,
        })),
      });

      const savedAllocations = await tx.expenseCorrectionAllocation.findMany({
        where: {
          expenseCorrectionId: correction.id,
        },
        select: {
          id: true,
          membershipId: true,
          amount: true,
        },
      });

      // Post the new linked expense debits.
      const newLedgerRows = savedAllocations
        .filter((allocation) => toPaisa(allocation.amount.toString()) > 0n)
        .map((allocation) => ({
          workspaceId,
          cycleId,
          membershipId: allocation.membershipId,
          expenseCorrectionAllocationId: allocation.id,
          type: "EXPENSE_ALLOCATION",
          signedAmount: fromPaisa(-toPaisa(allocation.amount.toString())),
          transactionDate: next.expenseDate,
          description: `${next.category}: ${next.title}`,
          actorUserId,
        }));

      if (newLedgerRows.length > 0) {
        await tx.moneyTransaction.createMany({
          data: newLedgerRows,
        });
      }

      await createAudit(tx, {
        workspaceId,
        membershipId: actorMembershipId,
        actorUserId,
        action: "ADJUST",
        entityType: "EXPENSE",
        entityId: existing.id,
        oldValues: {
          category: current.category,
          title: current.title,
          description: current.description ?? null,
          totalAmount: current.totalAmount.toString(),
          expenseDate: current.expenseDate.toISOString(),
          receiptFileId: current.receiptFileId ?? null,
          revision: latestCorrection?.revision ?? 0,
        },
        newValues: {
          category: next.category,
          title: next.title,
          description: next.description ?? null,
          totalAmount: totalPaisa.toString(),
          expenseDate: next.expenseDate.toISOString(),
          receiptFileId: next.receiptFileId ?? null,
          revision,
        },
        reason: data.reason,
      });

      return {
        expenseId: existing.id,
        correctionId: correction.id,
        revision,
        category: correction.category,
        title: correction.title,
        totalAmount: correction.totalAmount.toString(),
        expenseDate: correction.expenseDate,
        reason: correction.reason,
        allocations: savedAllocations.map((allocation) => ({
          membershipId: allocation.membershipId,
          amount: allocation.amount.toString(),
        })),
        reversedLedgerEntries: allocationDebits.length,
        newLedgerEntries: newLedgerRows.length,
      };
    },
    {
      isolationLevel: "Serializable",
    },
  );
}

export async function getExpenses({ workspaceId, cycleId }) {
  const cycle = await getCycle(prisma, workspaceId, cycleId);

  const expenses = await prisma.expense.findMany({
    where: {
      workspaceId,
      cycleId,
    },
    include: {
      allocations: {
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
        orderBy: {
          membershipId: "asc",
        },
      },
      createdBy: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
      corrections: {
        orderBy: {
          revision: "desc",
        },
        take: 1,
        include: {
          allocations: {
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
          },
        },
      },
    },
    orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
  });

  const effectiveExpenses = expenses.map((expense) => {
    const latest = expense.corrections?.[0];

    if (!latest) {
      return expense;
    }

    return {
      ...expense,
      category: latest.category,
      title: latest.title,
      description: latest.description,
      totalAmount: latest.totalAmount,
      expenseDate: latest.expenseDate,
      receiptFileId: latest.receiptFileId,
      allocations: latest.allocations,
      correctionRevision: latest.revision,
      correctionReason: latest.reason,
      correctedAt: latest.createdAt,
    };
  });

  const categoryTotals = {
    AUNTY: 0n,
    WOOD: 0n,
    DETERGENT: 0n,
    OTHER: 0n,
  };

  let grandTotal = 0n;

  for (const expense of effectiveExpenses) {
    const amount = toPaisa(expense.totalAmount.toString());

    categoryTotals[expense.category] += amount;
    grandTotal += amount;
  }

  return {
    cycle: {
      id: cycle.id,
      year: cycle.year,
      month: cycle.month,
      status: cycle.status,
    },
    summary: {
      expenseCount: effectiveExpenses.length,
      totalExpenses: fromPaisa(grandTotal),
      categoryTotals: Object.fromEntries(
        Object.entries(categoryTotals).map(([category, amount]) => [
          category,
          fromPaisa(amount),
        ]),
      ),
    },
    expenses: effectiveExpenses.map(serializeExpense),
  };
}
