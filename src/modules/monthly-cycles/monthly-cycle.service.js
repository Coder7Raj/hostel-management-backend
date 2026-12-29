import { Prisma } from "@prisma/client";
import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";
import { createNotifications } from "../notifications/notification.service.js";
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

async function addCycleAudit(
  tx,
  {
    workspaceId,
    membershipId,
    actorUserId,
    cycleId,
    action,
    oldValues,
    newValues,
    reason,
    ipAddress,
    userAgent,
  },
) {
  await tx.auditLog.create({
    data: {
      workspaceId,
      membershipId,
      actorUserId,
      action,
      entityType: "MONTHLY_CYCLE",
      entityId: cycleId,
      oldValues: oldValues ?? undefined,
      newValues: newValues ?? undefined,
      reason: reason ?? undefined,
      ipAddress: ipAddress ?? undefined,
      userAgent: userAgent ?? undefined,
    },
  });
}

export async function createMonthlyCycle({
  workspaceId,
  actorUserId,
  actorMembershipId,
  ipAddress,
  userAgent,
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

      await addCycleAudit(tx, {
        workspaceId,
        membershipId: actorMembershipId,
        actorUserId,
        cycleId: cycle.id,
        action: "CREATE",
        oldValues: null,
        newValues: {
          year,
          month,
          status: "DRAFT",
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
        },
        reason: "Monthly cycle created.",
        ipAddress,
        userAgent,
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
  actorMembershipId,
  ipAddress,
  userAgent,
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

      await addCycleAudit(tx, {
        workspaceId,
        membershipId: actorMembershipId,
        actorUserId,
        cycleId,
        action: nextStatus === "REOPENED" ? "REOPEN" : "UPDATE",
        oldValues: {
          status: cycle.status,
        },
        newValues: {
          status: nextStatus,
          ...(nextStatus === "REOPENED"
            ? {
                reopenCount: cycle.reopenCount + 1,
                reopenReason: reason,
              }
            : {}),
        },
        reason,
        ipAddress,
        userAgent,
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

      const cycleLabel = `${cycle.year}-${String(cycle.month).padStart(2, "0")}`;

      const notificationMessages = {
        OPEN: {
          title: "Monthly cycle opened",
          message: `The ${cycleLabel} monthly cycle is now open.`,
        },
        READY_FOR_REVIEW: {
          title: "Monthly cycle ready for review",
          message: `The ${cycleLabel} monthly cycle is ready for financial review.`,
        },
        REOPENED: {
          title: "Monthly cycle reopened",
          message: `The ${cycleLabel} monthly cycle has been reopened. Reason: ${reason}`,
        },
      };

      const notification = notificationMessages[nextStatus];

      if (notification && recipients.length > 0) {
        await createNotifications({
          tx,
          workspaceId,
          membershipIds: recipients.map((membership) => membership.id),
          title: notification.title,
          message: notification.message,
        });
      }

      return tx.monthlyCycle.findUnique({
        where: { id: cycleId },
      });
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}

export function openMonthlyCycle({
  workspaceId,
  cycleId,
  actorUserId,
  actorMembershipId,
  ipAddress,
  userAgent,
}) {
  return transitionCycle({
    workspaceId,
    cycleId,
    actorUserId,
    actorMembershipId,
    ipAddress,
    userAgent,
    allowedStatuses: ["DRAFT"],
    nextStatus: "OPEN",
  });
}

export function markCycleReadyForReview({
  workspaceId,
  cycleId,
  actorUserId,
  actorMembershipId,
  ipAddress,
  userAgent,
}) {
  return transitionCycle({
    workspaceId,
    cycleId,
    actorUserId,
    actorMembershipId,
    ipAddress,
    userAgent,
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
  actorMembershipId,
  ipAddress,
  userAgent,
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
    actorMembershipId,
    ipAddress,
    userAgent,
    allowedStatuses: ["CLOSED"],
    nextStatus: "REOPENED",
    reason,
  });
}
