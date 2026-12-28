import {
  createCycleSchema,
  cycleIdSchema,
  reopenCycleSchema,
} from "./monthly-cycle.validation.js";

import {
  closeMonthlyCycle,
  createMonthlyCycle,
  getMonthlyCycle,
  listMonthlyCycles,
  markCycleReadyForReview,
  openMonthlyCycle,
  reopenMonthlyCycle,
} from "./monthly-cycle.service.js";
import { getMonthlyFinancialSummary } from "./monthly-financial.service.js";

export async function createCycleController(req, res) {
  const data = createCycleSchema.parse(req.body);

  const cycle = await createMonthlyCycle({
    ...data,
    workspaceId: req.workspaceId,
    actorUserId: req.user.id,
    actorMembershipId: req.membership.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
  });

  res.status(201).json({
    success: true,
    data: cycle,
  });
}

export async function listCyclesController(req, res) {
  const cycles = await listMonthlyCycles(req.workspaceId);

  res.json({
    success: true,
    data: cycles,
  });
}

export async function getCycleController(req, res) {
  const { cycleId } = cycleIdSchema.parse(req.params);

  const cycle = await getMonthlyCycle({
    workspaceId: req.workspaceId,
    cycleId,
  });

  res.json({
    success: true,
    data: cycle,
  });
}

export async function openCycleController(req, res) {
  const { cycleId } = cycleIdSchema.parse(req.params);

  const cycle = await openMonthlyCycle({
    workspaceId: req.workspaceId,
    cycleId,
    actorUserId: req.user.id,
    actorMembershipId: req.membership.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
  });

  res.json({ success: true, data: cycle });
}

export async function readyCycleController(req, res) {
  const { cycleId } = cycleIdSchema.parse(req.params);

  const cycle = await markCycleReadyForReview({
    workspaceId: req.workspaceId,
    cycleId,
    actorUserId: req.user.id,
    actorMembershipId: req.membership.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
  });

  res.json({ success: true, data: cycle });
}

export async function closeCycleController(req, res) {
  const { cycleId } = cycleIdSchema.parse(req.params);

  const result = await closeMonthlyCycle({
    workspaceId: req.workspaceId,
    cycleId,
    actorUserId: req.user.id,
    actorMembershipId: req.membership.id,
  });

  res.json({
    success: true,
    data: result,
  });
}

export async function reopenCycleController(req, res) {
  const { cycleId } = cycleIdSchema.parse(req.params);
  const { reason } = reopenCycleSchema.parse(req.body);

  const cycle = await reopenMonthlyCycle({
    workspaceId: req.workspaceId,
    cycleId,
    actorUserId: req.user.id,
    actorMembershipId: req.membership.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    reason,
  });

  res.json({ success: true, data: cycle });
}

export async function financialSummaryController(req, res) {
  const { cycleId } = cycleIdSchema.parse(req.params);

  const summary = await getMonthlyFinancialSummary({
    workspaceId: req.workspaceId,
    cycleId,
  });

  res.json({
    success: true,
    data: summary,
  });
}
