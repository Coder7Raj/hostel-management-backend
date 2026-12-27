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

export async function createCycleController(req, res) {
  const data = createCycleSchema.parse(req.body);

  const cycle = await createMonthlyCycle({
    ...data,
    workspaceId: req.workspaceId,
    actorUserId: req.user.id,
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
  });

  res.json({ success: true, data: cycle });
}

export async function readyCycleController(req, res) {
  const { cycleId } = cycleIdSchema.parse(req.params);

  const cycle = await markCycleReadyForReview({
    workspaceId: req.workspaceId,
    cycleId,
    actorUserId: req.user.id,
  });

  res.json({ success: true, data: cycle });
}

export async function closeCycleController(req, res) {
  const { cycleId } = cycleIdSchema.parse(req.params);

  const cycle = await closeMonthlyCycle({
    workspaceId: req.workspaceId,
    cycleId,
    actorUserId: req.user.id,
  });

  res.json({ success: true, data: cycle });
}

export async function reopenCycleController(req, res) {
  const { cycleId } = cycleIdSchema.parse(req.params);
  const { reason } = reopenCycleSchema.parse(req.body);

  const cycle = await reopenMonthlyCycle({
    workspaceId: req.workspaceId,
    cycleId,
    actorUserId: req.user.id,
    reason,
  });

  res.json({ success: true, data: cycle });
}
