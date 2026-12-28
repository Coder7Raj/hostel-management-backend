import { asyncHandler } from "../../utils/async-handler.js";

import {
  createWorkspaceSchema,
  updateRiceSettingsSchema,
} from "./workspace.validation.js";

import {
  createWorkspace,
  getUserWorkspaces,
  getWorkspaceDetails,
  updateWorkspaceRiceSettings,
} from "./workspace.service.js";

export const create = asyncHandler(async (req, res) => {
  const data = createWorkspaceSchema.parse(req.body);

  const workspace = await createWorkspace(req.user.id, data);

  res.status(201).json({
    success: true,
    message: "Workspace created successfully. You are the Main Admin.",
    workspace,
  });
});

export const list = asyncHandler(async (req, res) => {
  const workspaces = await getUserWorkspaces(req.user.id);

  res.status(200).json({
    success: true,
    count: workspaces.length,
    workspaces,
  });
});

export const details = asyncHandler(async (req, res) => {
  const workspace = await getWorkspaceDetails(req.workspaceId);

  res.status(200).json({
    success: true,
    workspace,
  });
});

export const updateRiceSettings = asyncHandler(async (req, res) => {
  const data = updateRiceSettingsSchema.parse(req.body);

  const settings = await updateWorkspaceRiceSettings({
    workspaceId: req.workspaceId,
    membershipId: req.membership.id,
    actorUserId: req.user.id,
    riceLowThresholdBowls: data.riceLowThresholdBowls,
  });

  res.status(200).json({
    success: true,
    message: "Rice settings updated successfully.",
    settings,
  });
});
