import { prisma } from "../database/prisma.js";
import { HttpError } from "../utils/http-error.js";

export async function requireOpenCycle(req, res, next) {
  try {
    const cycleId = req.params.cycleId || req.body.cycleId;

    if (!cycleId) {
      throw new HttpError(400, "Monthly cycle ID is required.");
    }

    const cycle = await prisma.monthlyCycle.findFirst({
      where: {
        id: cycleId,
        workspaceId: req.workspaceId,
      },
    });

    if (!cycle) {
      throw new HttpError(404, "Monthly cycle not found.");
    }

    if (cycle.status !== "OPEN") {
      throw new HttpError(
        409,
        "This monthly cycle is not open for normal operations.",
      );
    }

    req.monthlyCycle = cycle;
    next();
  } catch (error) {
    next(error);
  }
}
