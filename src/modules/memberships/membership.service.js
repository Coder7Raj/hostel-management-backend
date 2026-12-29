import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";

const membershipSelect = {
  id: true,
  status: true,
  officialJoiningDate: true,
  firstMealDate: true,
  officialLeavingDate: true,
  lastMealDate: true,
  joinedAt: true,
  leftAt: true,
  createdAt: true,
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
    },
  },
  roles: {
    select: {
      role: true,
      assignedAt: true,
    },
  },
};

export async function listMembers(workspaceId) {
  return prisma.membership.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "asc" },
    select: membershipSelect,
  });
}

async function findMembership(tx, workspaceId, membershipId) {
  const membership = await tx.membership.findFirst({
    where: { id: membershipId, workspaceId },
    include: { roles: true },
  });

  if (!membership) {
    throw new HttpError(404, "Resident membership not found.");
  }

  return membership;
}

function assertNotMainAdmin(membership) {
  if (membership.roles.some((role) => role.role === "MAIN_ADMIN")) {
    throw new HttpError(
      403,
      "The Main Admin membership cannot be changed through this endpoint.",
    );
  }
}

export async function updateMembership({
  workspaceId,
  membershipId,
  actorUserId,
  data,
}) {
  return prisma.$transaction(async (tx) => {
    const membership = await findMembership(tx, workspaceId, membershipId);

    assertNotMainAdmin(membership);

    if (membership.userId === actorUserId) {
      throw new HttpError(
        403,
        "You cannot change your own membership through this endpoint.",
      );
    }

    if (membership.status === "LEFT") {
      throw new HttpError(
        409,
        "A resident who has left cannot be reactivated through this endpoint.",
      );
    }

    if (membership.status === "REJECTED") {
      throw new HttpError(
        409,
        "A rejected membership cannot be edited through this endpoint.",
      );
    }

    const next = {
      officialJoiningDate:
        data.officialJoiningDate ?? membership.officialJoiningDate,
      firstMealDate: data.firstMealDate ?? membership.firstMealDate,
      officialLeavingDate:
        data.officialLeavingDate ?? membership.officialLeavingDate,
      lastMealDate: data.lastMealDate ?? membership.lastMealDate,
      status: data.status ?? membership.status,
    };

    if (
      next.officialJoiningDate &&
      next.firstMealDate &&
      next.firstMealDate < next.officialJoiningDate
    ) {
      throw new HttpError(
        400,
        "First meal date cannot be earlier than the official joining date.",
      );
    }

    if (
      next.officialLeavingDate &&
      next.lastMealDate &&
      next.lastMealDate > next.officialLeavingDate
    ) {
      throw new HttpError(
        400,
        "Last meal date cannot be later than the official leaving date.",
      );
    }

    if (
      next.status === "LEFT" &&
      (!next.officialLeavingDate || !next.lastMealDate)
    ) {
      throw new HttpError(
        400,
        "Official leaving date and last meal date are required before marking a resident as LEFT.",
      );
    }

    const now = new Date();

    return tx.membership.update({
      where: { id: membership.id },
      data: {
        ...data,
        joinedAt:
          next.status === "ACTIVE"
            ? (membership.joinedAt ?? now)
            : membership.joinedAt,
        leftAt:
          next.status === "LEFT"
            ? (membership.leftAt ?? now)
            : membership.leftAt,
      },
      select: membershipSelect,
    });
  });
}

export async function approveMembership({
  workspaceId,
  membershipId,
  actorUserId,
}) {
  return prisma.$transaction(async (tx) => {
    const membership = await findMembership(tx, workspaceId, membershipId);

    assertNotMainAdmin(membership);

    if (membership.userId === actorUserId) {
      throw new HttpError(403, "You cannot approve your own membership.");
    }

    if (membership.status !== "PENDING") {
      throw new HttpError(
        409,
        "Only pending membership requests can be approved.",
      );
    }

    const now = new Date();

    const updated = await tx.membership.update({
      where: { id: membership.id },
      data: {
        status: "ACTIVE",
        joinedAt: membership.joinedAt ?? now,
      },
      select: membershipSelect,
    });

    await tx.auditLog.create({
      data: {
        workspaceId,
        membershipId: membership.id,
        actorUserId,
        action: "JOIN",
        entityType: "MEMBERSHIP",
        entityId: membership.id,
        oldValues: {
          status: "PENDING",
        },
        newValues: {
          status: "ACTIVE",
        },
        reason: "Membership request approved by Main Admin.",
      },
    });

    return updated;
  });
}

export async function rejectMembership({
  workspaceId,
  membershipId,
  actorUserId,
  reason,
}) {
  return prisma.$transaction(async (tx) => {
    const membership = await findMembership(tx, workspaceId, membershipId);

    assertNotMainAdmin(membership);

    if (membership.userId === actorUserId) {
      throw new HttpError(403, "You cannot reject your own membership.");
    }

    if (membership.status !== "PENDING") {
      throw new HttpError(
        409,
        "Only pending membership requests can be rejected.",
      );
    }

    const updated = await tx.membership.update({
      where: { id: membership.id },
      data: {
        status: "REJECTED",
      },
      select: membershipSelect,
    });

    await tx.auditLog.create({
      data: {
        workspaceId,
        membershipId: membership.id,
        actorUserId,
        action: "UPDATE",
        entityType: "MEMBERSHIP",
        entityId: membership.id,
        oldValues: {
          status: "PENDING",
        },
        newValues: {
          status: "REJECTED",
        },
        reason: reason || "Membership request rejected by Main Admin.",
      },
    });

    return updated;
  });
}
