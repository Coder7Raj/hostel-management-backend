import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";
import { createSlug } from "../../utils/slug.js";

export async function createWorkspace(userId, data) {
  const slug = createSlug(data.name);

  const workspace = await prisma.$transaction(async (tx) => {
    return tx.workspace.create({
      data: {
        name: data.name,
        description: data.description || null,
        slug,
        createdById: userId,
        memberships: {
          create: {
            userId,
            status: "ACTIVE",
            joinedAt: new Date(),
            roles: {
              create: [
                { role: "MAIN_ADMIN", assignedAt: new Date() },
                { role: "RESIDENT", assignedAt: new Date() },
              ],
            },
          },
        },
      },
      include: {
        memberships: {
          include: {
            roles: true,
          },
        },
      },
    });
  });

  const membership = workspace.memberships[0];

  return {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    description: workspace.description,
    timezone: workspace.timezone,
    currency: workspace.currency,
    riceLowThresholdBowls: workspace.riceLowThresholdBowls.toString(),
    status: workspace.status,
    createdAt: workspace.createdAt,
    membership: {
      id: membership.id,
      status: membership.status,
      roles: membership.roles.map((role) => role.role),
    },
  };
}

export async function getUserWorkspaces(userId) {
  const memberships = await prisma.membership.findMany({
    where: {
      userId,
      status: "ACTIVE",
      workspace: {
        status: "ACTIVE",
      },
    },
    include: {
      workspace: true,
      roles: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  return memberships.map((membership) => ({
    membershipId: membership.id,
    workspace: {
      id: membership.workspace.id,
      name: membership.workspace.name,
      slug: membership.workspace.slug,
      description: membership.workspace.description,
      timezone: membership.workspace.timezone,
      currency: membership.workspace.currency,
      riceLowThresholdBowls:
        membership.workspace.riceLowThresholdBowls.toString(),
      status: membership.workspace.status,
    },
    roles: membership.roles.map((role) => role.role),
  }));
}

export async function getWorkspaceDetails(workspaceId) {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      timezone: true,
      currency: true,
      riceLowThresholdBowls: true,
      status: true,
      createdAt: true,
    },
  });

  if (!workspace) {
    throw new HttpError(404, "Workspace not found.");
  }

  return {
    ...workspace,
    riceLowThresholdBowls: workspace.riceLowThresholdBowls.toString(),
  };
}

export async function updateWorkspaceRiceSettings({
  workspaceId,
  membershipId,
  actorUserId,
  riceLowThresholdBowls,
}) {
  return prisma.$transaction(async (tx) => {
    const workspace = await tx.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        id: true,
        riceLowThresholdBowls: true,
      },
    });

    if (!workspace) {
      throw new HttpError(404, "Workspace not found.");
    }

    const oldThreshold = workspace.riceLowThresholdBowls.toString();

    const updated = await tx.workspace.update({
      where: { id: workspaceId },
      data: {
        riceLowThresholdBowls,
      },
      select: {
        id: true,
        riceLowThresholdBowls: true,
      },
    });

    await tx.auditLog.create({
      data: {
        workspaceId,
        membershipId,
        actorUserId,
        action: "UPDATE",
        entityType: "WORKSPACE_SETTINGS",
        entityId: workspaceId,
        oldValues: {
          riceLowThresholdBowls: oldThreshold,
        },
        newValues: {
          riceLowThresholdBowls: updated.riceLowThresholdBowls.toString(),
        },
      },
    });

    return {
      workspaceId: updated.id,
      riceLowThresholdBowls: updated.riceLowThresholdBowls.toString(),
    };
  });
}
