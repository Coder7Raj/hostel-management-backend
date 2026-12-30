import { Prisma } from "@prisma/client";
import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";

const assignmentInclude = {
  membership: {
    select: {
      id: true,
      status: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  },
};

function isCancelled(assignment) {
  return (
    assignment.effectiveTo &&
    assignment.effectiveTo.getTime() === assignment.effectiveFrom.getTime()
  );
}

async function writeAssignmentAudit(
  tx,
  {
    workspaceId,
    actorUserId,
    actorMembershipId,
    assignmentId,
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
      membershipId: actorMembershipId || undefined,
      actorUserId,
      action,
      entityType: "MANAGER_ASSIGNMENT",
      entityId: assignmentId,
      oldValues,
      newValues,
      reason,
      ipAddress,
      userAgent,
    },
  });
}

export async function assignManager({
  workspaceId,
  assignedById,
  membershipId,
  managerType,
  effectiveFrom,
}) {
  const now = new Date();

  if (
    !(effectiveFrom instanceof Date) ||
    Number.isNaN(effectiveFrom.getTime())
  ) {
    throw new HttpError(400, "Invalid effective date.");
  }

  return prisma.$transaction(
    async (tx) => {
      const membership = await tx.membership.findFirst({
        where: {
          id: membershipId,
          workspaceId,
          status: "ACTIVE",
        },
      });

      if (!membership) {
        throw new HttpError(
          404,
          "Active resident membership not found in this workspace.",
        );
      }

      const existingAssignments = await tx.managerAssignment.findMany({
        where: {
          workspaceId,
          managerType,
          effectiveFrom: { gte: effectiveFrom },
        },
      });

      if (existingAssignments.some((item) => !isCancelled(item))) {
        throw new HttpError(
          409,
          "A manager assignment already exists at or after this effective date. Resolve the scheduled assignment first.",
        );
      }

      const currentAssignment = await tx.managerAssignment.findFirst({
        where: {
          workspaceId,
          managerType,
          effectiveFrom: { lt: effectiveFrom },
          OR: [{ effectiveTo: null }, { effectiveTo: { gt: effectiveFrom } }],
        },
        orderBy: { effectiveFrom: "desc" },
      });

      if (currentAssignment?.membershipId === membershipId) {
        throw new HttpError(
          409,
          "This resident already holds this manager assignment at the selected time.",
        );
      }

      if (currentAssignment) {
        await tx.managerAssignment.update({
          where: { id: currentAssignment.id },
          data: { effectiveTo: effectiveFrom },
        });
      }

      const assignment = await tx.managerAssignment.create({
        data: {
          workspaceId,
          membershipId,
          managerType,
          effectiveFrom,
          assignedById,
        },
        include: assignmentInclude,
      });

      return {
        assignment,
        replacedAssignmentId: currentAssignment?.id ?? null,
        effectiveImmediately: effectiveFrom <= now,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}

export async function updateScheduledManagerAssignment({
  workspaceId,
  assignmentId,
  membershipId,
  effectiveFrom,
  actorUserId,
  actorMembershipId,
  ipAddress,
  userAgent,
}) {
  const now = new Date();

  if (
    !(effectiveFrom instanceof Date) ||
    Number.isNaN(effectiveFrom.getTime())
  ) {
    throw new HttpError(400, "Invalid effective date.");
  }

  return prisma.$transaction(
    async (tx) => {
      const assignment = await tx.managerAssignment.findFirst({
        where: { id: assignmentId, workspaceId },
        include: assignmentInclude,
      });

      if (!assignment || isCancelled(assignment)) {
        throw new HttpError(404, "Scheduled assignment not found.");
      }

      if (assignment.effectiveFrom <= now) {
        throw new HttpError(
          409,
          "Only future scheduled assignments can be edited.",
        );
      }

      const membership = await tx.membership.findFirst({
        where: {
          id: membershipId,
          workspaceId,
          status: "ACTIVE",
        },
      });

      if (!membership) {
        throw new HttpError(
          404,
          "Active resident membership not found in this workspace.",
        );
      }

      const otherFutureAssignments = await tx.managerAssignment.findMany({
        where: {
          workspaceId,
          managerType: assignment.managerType,
          id: { not: assignmentId },
          effectiveFrom: { gte: effectiveFrom },
        },
      });

      if (otherFutureAssignments.some((item) => !isCancelled(item))) {
        throw new HttpError(
          409,
          "Another assignment already exists at or after the selected date.",
        );
      }

      const previousAssignment = await tx.managerAssignment.findFirst({
        where: {
          workspaceId,
          managerType: assignment.managerType,
          effectiveTo: assignment.effectiveFrom,
          effectiveFrom: { lt: assignment.effectiveFrom },
        },
        orderBy: { effectiveFrom: "desc" },
      });

      if (
        previousAssignment &&
        effectiveFrom <= previousAssignment.effectiveFrom
      ) {
        throw new HttpError(
          409,
          "The new effective date must be after the previous manager's start date.",
        );
      }

      if (previousAssignment) {
        await tx.managerAssignment.update({
          where: { id: previousAssignment.id },
          data: { effectiveTo: effectiveFrom },
        });
      }

      const updated = await tx.managerAssignment.update({
        where: { id: assignmentId },
        data: {
          membershipId,
          effectiveFrom,
        },
        include: assignmentInclude,
      });

      await writeAssignmentAudit(tx, {
        workspaceId,
        actorUserId,
        actorMembershipId,
        assignmentId,
        action: "UPDATE",
        oldValues: {
          membershipId: assignment.membershipId,
          managerType: assignment.managerType,
          effectiveFrom: assignment.effectiveFrom.toISOString(),
        },
        newValues: {
          membershipId,
          managerType: assignment.managerType,
          effectiveFrom: effectiveFrom.toISOString(),
        },
        reason: "Scheduled manager assignment edited.",
        ipAddress,
        userAgent,
      });

      return {
        assignment: updated,
        effectiveImmediately: effectiveFrom <= now,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}

export async function cancelScheduledManagerAssignment({
  workspaceId,
  assignmentId,
  actorUserId,
  actorMembershipId,
  reason,
  ipAddress,
  userAgent,
}) {
  const now = new Date();

  return prisma.$transaction(
    async (tx) => {
      const assignment = await tx.managerAssignment.findFirst({
        where: { id: assignmentId, workspaceId },
        include: assignmentInclude,
      });

      if (!assignment || isCancelled(assignment)) {
        throw new HttpError(404, "Scheduled assignment not found.");
      }

      if (assignment.effectiveFrom <= now) {
        throw new HttpError(
          409,
          "Only future scheduled assignments can be cancelled.",
        );
      }

      const previousAssignment = await tx.managerAssignment.findFirst({
        where: {
          workspaceId,
          managerType: assignment.managerType,
          effectiveTo: assignment.effectiveFrom,
          effectiveFrom: { lt: assignment.effectiveFrom },
        },
        orderBy: { effectiveFrom: "desc" },
      });

      // Restore the previous manager's assignment period.
      if (previousAssignment) {
        await tx.managerAssignment.update({
          where: { id: previousAssignment.id },
          data: { effectiveTo: null },
        });
      }

      const cancelled = await tx.managerAssignment.update({
        where: { id: assignmentId },
        data: {
          effectiveTo: assignment.effectiveFrom,
        },
        include: assignmentInclude,
      });

      await writeAssignmentAudit(tx, {
        workspaceId,
        actorUserId,
        actorMembershipId,
        assignmentId,
        action: "DELETE",
        oldValues: {
          membershipId: assignment.membershipId,
          managerType: assignment.managerType,
          effectiveFrom: assignment.effectiveFrom.toISOString(),
        },
        newValues: {
          cancelled: true,
          effectiveTo: assignment.effectiveFrom.toISOString(),
        },
        reason,
        ipAddress,
        userAgent,
      });

      return cancelled;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}

export async function getManagerAssignments({ workspaceId, managerType }) {
  const now = new Date();

  const where = {
    workspaceId,
    ...(managerType ? { managerType } : {}),
  };

  const assignments = await prisma.managerAssignment.findMany({
    where,
    include: assignmentInclude,
    orderBy: [{ managerType: "asc" }, { effectiveFrom: "desc" }],
  });

  return assignments.map((assignment) => {
    const cancelled = isCancelled(assignment);

    return {
      ...assignment,
      isCancelled: cancelled,
      isCurrent:
        !cancelled &&
        assignment.effectiveFrom <= now &&
        (!assignment.effectiveTo || assignment.effectiveTo > now),
      isScheduled: !cancelled && assignment.effectiveFrom > now,
      isHistorical:
        !cancelled &&
        assignment.effectiveTo !== null &&
        assignment.effectiveTo <= now,
    };
  });
}

export async function getCurrentManagers(workspaceId) {
  const now = new Date();

  return prisma.managerAssignment.findMany({
    where: {
      workspaceId,
      effectiveFrom: { lte: now },
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
    },
    include: assignmentInclude,
    orderBy: { managerType: "asc" },
  });
}
