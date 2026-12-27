import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";

export async function listMembers(workspaceId) {
  return prisma.membership.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "asc" },
    select: {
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
    },
  });
}

export async function updateMembership({
  workspaceId,
  membershipId,
  actorUserId,
  data,
}) {
  return prisma.$transaction(async (tx) => {
    const membership = await tx.membership.findFirst({
      where: {
        id: membershipId,
        workspaceId,
      },
      include: {
        roles: true,
      },
    });

    if (!membership) {
      throw new HttpError(404, "Resident membership not found.");
    }

    // Never allow membership-management APIs to modify the Main Admin.
    if (membership.roles.some((role) => role.role === "MAIN_ADMIN")) {
      throw new HttpError(
        403,
        "The Main Admin membership cannot be changed through this endpoint.",
      );
    }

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
        leftAt: next.status === "LEFT" ? now : membership.leftAt,
      },
      select: {
        id: true,
        status: true,
        officialJoiningDate: true,
        firstMealDate: true,
        officialLeavingDate: true,
        lastMealDate: true,
        joinedAt: true,
        leftAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
  });
}
