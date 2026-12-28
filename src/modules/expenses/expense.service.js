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
      const ledgerRows = allocations
        .filter((allocation) => toPaisa(allocation.amount) > 0n)
        .map((allocation) => ({
          workspaceId,
          cycleId,
          membershipId: allocation.membershipId,
          type: "EXPENSE_ALLOCATION",
          signedAmount: fromPaisa(-toPaisa(allocation.amount)),
          transactionDate: expenseDate,
          description: `${data.category}: ${data.title}`,
          actorUserId,
        }));

      if (ledgerRows.length) {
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
    },
    orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
  });

  const categoryTotals = {
    AUNTY: 0n,
    WOOD: 0n,
    DETERGENT: 0n,
    OTHER: 0n,
  };

  let grandTotal = 0n;

  for (const expense of expenses) {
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
      expenseCount: expenses.length,
      totalExpenses: fromPaisa(grandTotal),
      categoryTotals: Object.fromEntries(
        Object.entries(categoryTotals).map(([category, amount]) => [
          category,
          fromPaisa(amount),
        ]),
      ),
    },
    expenses: expenses.map(serializeExpense),
  };
}
