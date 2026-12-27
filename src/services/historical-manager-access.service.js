import { prisma } from "../database/prisma.js";
import { HttpError } from "../utils/http-error.js";

export async function assertHistoricalManagerAccess({
  workspaceId,
  managerType,
  actingUserId,
  recordDate,
}) {
  const assignment = await prisma.managerAssignment.findFirst({
    where: {
      workspaceId,
      managerType,
      effectiveFrom: { lte: recordDate },
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: recordDate } }],
      membership: {
        userId: actingUserId,
      },
    },
    select: { id: true },
  });

  if (!assignment) {
    throw new HttpError(
      403,
      "Only the manager assigned during the affected period can correct this historical record.",
    );
  }

  return true;
}
