import { asyncHandler } from "../../utils/async-handler.js";
import { createWorkspaceSchema } from "./workspace.validation.js";

import {
  createWorkspace,
  getUserWorkspaces,
  getWorkspaceDetails,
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
