import {
  acceptInvitationSchema,
  createInvitationSchema,
} from "./invitation.validation.js";

import {
  acceptInvitation,
  createInvitation,
  disableInvitation,
  listInvitations,
} from "./invitation.service.js";

export async function createInvitationController(req, res) {
  const data = createInvitationSchema.parse(req.body);

  const result = await createInvitation({
    ...data,
    workspaceId: req.workspaceId,
    createdById: req.user.id,
  });

  res.status(201).json({
    success: true,
    data: result,
  });
}

export async function listInvitationsController(req, res) {
  const invitations = await listInvitations(req.workspaceId);

  res.json({
    success: true,
    data: invitations,
  });
}

export async function disableInvitationController(req, res) {
  const result = await disableInvitation({
    workspaceId: req.workspaceId,
    invitationId: req.params.invitationId,
  });

  res.json({
    success: true,
    ...result,
  });
}

export async function acceptInvitationController(req, res) {
  const { token } = acceptInvitationSchema.parse(req.body);

  const result = await acceptInvitation({
    token,
    userId: req.user.id,
  });

  res.json({
    success: true,
    data: result,
  });
}
