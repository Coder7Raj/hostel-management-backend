import { prisma } from "../../database/prisma.js";
import { createSlug } from "../../utils/slug.js";

export async function createWorkspace(userId, data) {
  const slug = createSlug(data.name);

  const workspace = await prisma.$transaction(async (tx) => {
    const createdWorkspace = await tx.workspace.create({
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

    return createdWorkspace;
  });

  const membership = workspace.memberships[0];

  return {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    description: workspace.description,
    timezone: workspace.timezone,
    currency: workspace.currency,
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
      status: true,
      createdAt: true,
    },
  });

  if (!workspace) {
    const error = new Error("Workspace not found.");
    error.status = 404;
    throw error;
  }

  return workspace;
}
