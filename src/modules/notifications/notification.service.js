import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";

export async function createNotifications({
  tx = prisma,
  workspaceId,
  membershipIds,
  title,
  message,
  includeLeft = false,
}) {
  const uniqueMembershipIds = [...new Set(membershipIds)];

  if (!uniqueMembershipIds.length) {
    return { createdCount: 0 };
  }

  const recipients = await tx.membership.findMany({
    where: {
      workspaceId,
      id: { in: uniqueMembershipIds },
      status: {
        in: includeLeft ? ["ACTIVE", "LEFT"] : ["ACTIVE"],
      },
    },
    select: {
      id: true,
    },
  });

  if (!recipients.length) {
    return { createdCount: 0 };
  }

  const result = await tx.notification.createMany({
    data: recipients.map((membership) => ({
      workspaceId,
      membershipId: membership.id,
      title,
      message,
    })),
  });

  return { createdCount: result.count };
}

export async function getMyNotifications({
  workspaceId,
  membershipId,
  filters,
}) {
  const { page, limit, isRead } = filters;

  const where = {
    workspaceId,
    membershipId,
    ...(isRead !== undefined && {
      isRead: isRead === "true",
    }),
  };

  const [notifications, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        title: true,
        message: true,
        isRead: true,
        createdAt: true,
        readAt: true,
      },
    }),

    prisma.notification.count({ where }),

    prisma.notification.count({
      where: {
        workspaceId,
        membershipId,
        isRead: false,
      },
    }),
  ]);

  return {
    notifications,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
    unreadCount,
  };
}

export async function getMyUnreadNotificationCount({
  workspaceId,
  membershipId,
}) {
  const unreadCount = await prisma.notification.count({
    where: {
      workspaceId,
      membershipId,
      isRead: false,
    },
  });

  return { unreadCount };
}

export async function markNotificationAsRead({
  workspaceId,
  membershipId,
  notificationId,
}) {
  const notification = await prisma.notification.findFirst({
    where: {
      id: notificationId,
      workspaceId,
      membershipId,
    },
    select: {
      id: true,
      title: true,
      message: true,
      isRead: true,
      createdAt: true,
      readAt: true,
    },
  });

  if (!notification) {
    throw new HttpError(404, "Notification not found.");
  }

  if (notification.isRead) {
    return notification;
  }

  return prisma.notification.update({
    where: {
      id: notificationId,
    },
    data: {
      isRead: true,
      readAt: new Date(),
    },
    select: {
      id: true,
      title: true,
      message: true,
      isRead: true,
      createdAt: true,
      readAt: true,
    },
  });
}

export async function markAllNotificationsAsRead({
  workspaceId,
  membershipId,
}) {
  const result = await prisma.notification.updateMany({
    where: {
      workspaceId,
      membershipId,
      isRead: false,
    },
    data: {
      isRead: true,
      readAt: new Date(),
    },
  });

  return {
    updatedCount: result.count,
  };
}
