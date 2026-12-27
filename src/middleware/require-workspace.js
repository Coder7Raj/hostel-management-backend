import { prisma } from "../database/prisma.js";
import { asyncHandler } from "../utils/async-handler.js";

export const requireWorkspace = asyncHandler(async (req, res, next) => {
  const workspaceId = req.params.workspaceId || req.body.workspaceId;

  if (!workspaceId) {
    const error = new Error("Workspace ID is required.");
    error.status = 400;
    throw error;
  }

  const membership = await prisma.membership.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId,
        userId: req.user.id,
      },
    },
    include: {
      roles: true,
      workspace: {
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
        },
      },
    },
  });

  if (!membership || membership.status !== "ACTIVE") {
    const error = new Error("You do not have access to this workspace.");
    error.status = 403;
    throw error;
  }

  if (membership.workspace.status !== "ACTIVE") {
    const error = new Error("This workspace is not currently active.");
    error.status = 403;
    throw error;
  }

  req.membership = membership;
  req.workspace = membership.workspace;
  req.workspaceId = membership.workspaceId;
  req.roles = membership.roles.map((role) => role.role);

  next();
});
