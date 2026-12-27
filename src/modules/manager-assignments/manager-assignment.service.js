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

export async function assignManager({
  workspaceId,
  assignedById,
  membershipId,
  managerType,
  effectiveFrom,
}) {
  const now = new Date();

  if (Number.isNaN(effectiveFrom.getTime())) {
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
        include: {
          roles: true,
        },
      });

      if (!membership) {
        throw new HttpError(
          404,
          "Active resident membership not found in this workspace.",
        );
      }

      // Prevent overlapping scheduled assignments.
      const futureAssignment = await tx.managerAssignment.findFirst({
        where: {
          workspaceId,
          managerType,
          effectiveFrom: { gte: effectiveFrom },
        },
      });

      if (futureAssignment) {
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

      if (
        currentAssignment &&
        currentAssignment.membershipId === membershipId
      ) {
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

  return assignments.map((assignment) => ({
    ...assignment,
    isCurrent:
      assignment.effectiveFrom <= now &&
      (!assignment.effectiveTo || assignment.effectiveTo > now),
    isScheduled: assignment.effectiveFrom > now,
    isHistorical:
      assignment.effectiveTo !== null && assignment.effectiveTo <= now,
  }));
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
