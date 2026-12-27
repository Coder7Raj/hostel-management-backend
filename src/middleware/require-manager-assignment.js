import { prisma } from "../database/prisma.js";
import { HttpError } from "../utils/http-error.js";

export function requireManagerAssignment(managerType) {
  return async function managerAssignmentMiddleware(req, res, next) {
    try {
      if (!req.workspaceId || !req.membership?.id) {
        throw new HttpError(403, "Workspace membership is required.");
      }

      const now = new Date();

      const assignment = await prisma.managerAssignment.findFirst({
        where: {
          workspaceId: req.workspaceId,
          membershipId: req.membership.id,
          managerType,
          effectiveFrom: { lte: now },
          OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
        },
        select: {
          id: true,
          managerType: true,
          effectiveFrom: true,
          effectiveTo: true,
        },
      });

      if (!assignment) {
        throw new HttpError(
          403,
          `You are not the currently assigned ${managerType.replaceAll("_", " ").toLowerCase()}.`,
        );
      }

      req.managerAssignment = assignment;
      req.managerType = managerType;

      next();
    } catch (error) {
      next(error);
    }
  };
}
