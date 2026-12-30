import {
  cancelManagerAssignmentSchema,
  createManagerAssignmentSchema,
  managerAssignmentIdSchema,
  managerAssignmentQuerySchema,
  updateManagerAssignmentSchema,
} from "./manager-assignment.validation.js";

import {
  assignManager,
  cancelScheduledManagerAssignment,
  getCurrentManagers,
  getManagerAssignments,
  updateScheduledManagerAssignment,
} from "./manager-assignment.service.js";

function getAuditContext(req) {
  return {
    actorUserId: req.user.id,
    actorMembershipId: req.membership?.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
  };
}

export async function assignManagerController(req, res) {
  const data = createManagerAssignmentSchema.parse(req.body);

  const result = await assignManager({
    ...data,
    workspaceId: req.workspaceId,
    assignedById: req.user.id,
  });

  res.status(201).json({
    success: true,
    data: result,
  });
}

export async function updateScheduledManagerAssignmentController(req, res) {
  const { assignmentId } = managerAssignmentIdSchema.parse(req.params);
  const data = updateManagerAssignmentSchema.parse(req.body);

  const result = await updateScheduledManagerAssignment({
    ...data,
    assignmentId,
    workspaceId: req.workspaceId,
    ...getAuditContext(req),
  });

  res.json({
    success: true,
    data: result,
  });
}

export async function cancelScheduledManagerAssignmentController(req, res) {
  const { assignmentId } = managerAssignmentIdSchema.parse(req.params);
  const { reason } = cancelManagerAssignmentSchema.parse(req.body);

  const result = await cancelScheduledManagerAssignment({
    assignmentId,
    workspaceId: req.workspaceId,
    reason,
    ...getAuditContext(req),
  });

  res.json({
    success: true,
    message: "Scheduled manager assignment cancelled.",
    data: result,
  });
}

export async function listManagerAssignmentsController(req, res) {
  const query = managerAssignmentQuerySchema.parse(req.query);

  const assignments = await getManagerAssignments({
    workspaceId: req.workspaceId,
    managerType: query.managerType,
  });

  res.json({
    success: true,
    data: assignments,
  });
}

export async function getCurrentManagersController(req, res) {
  const managers = await getCurrentManagers(req.workspaceId);

  res.json({
    success: true,
    data: managers,
  });
}
