import {
  createManagerAssignmentSchema,
  managerAssignmentQuerySchema,
} from "./manager-assignment.validation.js";

import {
  assignManager,
  getCurrentManagers,
  getManagerAssignments,
} from "./manager-assignment.service.js";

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
