import { Prisma } from "@prisma/client";
import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";
import { closeMonthlyFinancialCycle } from "./monthly-financial.service.js";

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

// Dhaka midnight represented as a UTC Date.
function dhakaMonthBounds(year, month) {
  const startUtc = Date.UTC(year, month - 1, 1) - DHAKA_OFFSET_MS;
  const endUtc = Date.UTC(year, month, 1) - DHAKA_OFFSET_MS;

  return {
    startsAt: new Date(startUtc),
    endsAt: new Date(endUtc),
  };
}

async function addCycleEvent(
  tx,
  { workspaceId, cycleId, actorUserId, fromStatus, toStatus, reason },
) {
  await tx.monthlyCycleEvent.create({
    data: {
      workspaceId,
      cycleId,
      actorUserId,
      fromStatus: fromStatus ?? null,
      toStatus,
      reason: reason ?? null,
    },
  });
}

export async function createMonthlyCycle({
  workspaceId,
  actorUserId,
  year,
  month,
}) {
  const { startsAt, endsAt } = dhakaMonthBounds(year, month);

  try {
    return await prisma.$transaction(async (tx) => {
      const cycle = await tx.monthlyCycle.create({
        data: {
          workspaceId,
          year,
          month,
          status: "DRAFT",
          startsAt,
          endsAt,
        },
      });

      await addCycleEvent(tx, {
        workspaceId,
        cycleId: cycle.id,
        actorUserId,
        fromStatus: null,
        toStatus: "DRAFT",
        reason: "Monthly cycle created.",
      });

      return cycle;
    });
  } catch (error) {
    if (error.code === "P2002") {
      throw new HttpError(
        409,
        "A monthly cycle already exists for this workspace and month.",
      );
    }

    throw error;
  }
}

export async function listMonthlyCycles(workspaceId) {
  return prisma.monthlyCycle.findMany({
    where: { workspaceId },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    include: {
      _count: {
        select: { events: true },
      },
    },
  });
}

export async function getMonthlyCycle({ workspaceId, cycleId }) {
  const cycle = await prisma.monthlyCycle.findFirst({
    where: {
      id: cycleId,
      workspaceId,
    },
    include: {
      events: {
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!cycle) {
    throw new HttpError(404, "Monthly cycle not found.");
  }

  return cycle;
}

async function transitionCycle({
  workspaceId,
  cycleId,
  actorUserId,
  allowedStatuses,
  nextStatus,
  reason,
}) {
  return prisma.$transaction(
    async (tx) => {
      const cycle = await tx.monthlyCycle.findFirst({
        where: {
          id: cycleId,
          workspaceId,
        },
      });

      if (!cycle) {
        throw new HttpError(404, "Monthly cycle not found.");
      }

      if (!allowedStatuses.includes(cycle.status)) {
        throw new HttpError(
          409,
          `Cannot move cycle from ${cycle.status} to ${nextStatus}.`,
        );
      }

      const updateResult = await tx.monthlyCycle.updateMany({
        where: {
          id: cycleId,
          workspaceId,
          status: cycle.status,
        },
        data: {
          status: nextStatus,

          ...(nextStatus === "OPEN"
            ? {
                openedAt: new Date(),
                openedById: actorUserId,
              }
            : {}),

          ...(nextStatus === "READY_FOR_REVIEW"
            ? {
                readyAt: new Date(),
                readyById: actorUserId,
              }
            : {}),

          ...(nextStatus === "CLOSED"
            ? {
                closedAt: new Date(),
                closedById: actorUserId,
                closeVersion: { increment: 1 },
              }
            : {}),

          ...(nextStatus === "REOPENED"
            ? {
                reopenedAt: new Date(),
                reopenedById: actorUserId,
                reopenReason: reason,
                reopenCount: { increment: 1 },
              }
            : {}),
        },
      });

      if (updateResult.count !== 1) {
        throw new HttpError(
          409,
          "The cycle was changed by another request. Refresh and try again.",
        );
      }

      await addCycleEvent(tx, {
        workspaceId,
        cycleId,
        actorUserId,
        fromStatus: cycle.status,
        toStatus: nextStatus,
        reason,
      });

      return tx.monthlyCycle.findUnique({
        where: { id: cycleId },
      });
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}

export function openMonthlyCycle({ workspaceId, cycleId, actorUserId }) {
  return transitionCycle({
    workspaceId,
    cycleId,
    actorUserId,
    allowedStatuses: ["DRAFT"],
    nextStatus: "OPEN",
  });
}

export function markCycleReadyForReview({ workspaceId, cycleId, actorUserId }) {
  return transitionCycle({
    workspaceId,
    cycleId,
    actorUserId,
    allowedStatuses: ["OPEN"],
    nextStatus: "READY_FOR_REVIEW",
  });
}

export function closeMonthlyCycle({
  workspaceId,
  cycleId,
  actorUserId,
  actorMembershipId,
}) {
  return closeMonthlyFinancialCycle({
    workspaceId,
    cycleId,
    actorUserId,
    actorMembershipId,
  });
}

export async function reopenMonthlyCycle({
  workspaceId,
  cycleId,
  actorUserId,
  reason,
}) {
  const cycle = await prisma.monthlyCycle.findFirst({
    where: {
      id: cycleId,
      workspaceId,
    },
  });

  if (!cycle) {
    throw new HttpError(404, "Monthly cycle not found.");
  }

  const laterClosedCycle = await prisma.monthlyCycle.findFirst({
    where: {
      workspaceId,
      status: "CLOSED",
      startsAt: {
        gt: cycle.startsAt,
      },
    },
  });

  if (laterClosedCycle) {
    throw new HttpError(
      409,
      "This month cannot be reopened because a later month is already financially closed. A controlled reconciliation is required first.",
    );
  }

  return transitionCycle({
    workspaceId,
    cycleId,
    actorUserId,
    allowedStatuses: ["CLOSED"],
    nextStatus: "REOPENED",
    reason,
  });
}
