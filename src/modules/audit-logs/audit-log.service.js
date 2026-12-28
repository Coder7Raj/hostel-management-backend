import { prisma } from "../../database/prisma.js";

export async function getAuditLogs({ workspaceId, filters }) {
  const { page, limit, action, entityType, entityId, actorUserId, from, to } =
    filters;

  const where = {
    workspaceId,
    ...(action && { action }),
    ...(entityType && { entityType }),
    ...(entityId && { entityId }),
    ...(actorUserId && { actorUserId }),
    ...((from || to) && {
      createdAt: {
        ...(from && {
          gte: new Date(`${from}T00:00:00.000Z`),
        }),
        ...(to && {
          lt: new Date(
            new Date(`${to}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000,
          ),
        }),
      },
    }),
  };

  const [total, logs] = await prisma.$transaction([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        membershipId: true,
        actorUserId: true,
        action: true,
        entityType: true,
        entityId: true,
        oldValues: true,
        newValues: true,
        reason: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
      },
    }),
  ]);

  return {
    logs,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
}
