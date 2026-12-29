import {
  approveMembership,
  listMembers,
  rejectMembership,
  updateMembership,
} from "./membership.service.js";

import {
  rejectMembershipSchema,
  updateMembershipSchema,
} from "./membership.validation.js";

export async function listMembersController(req, res) {
  const members = await listMembers(req.workspaceId);

  res.json({
    success: true,
    data: members,
  });
}

export async function updateMembershipController(req, res) {
  const data = updateMembershipSchema.parse(req.body);

  const membership = await updateMembership({
    workspaceId: req.workspaceId,
    membershipId: req.params.membershipId,
    actorUserId: req.user.id,
    data,
  });

  res.json({
    success: true,
    data: membership,
  });
}

export async function approveMembershipController(req, res) {
  const membership = await approveMembership({
    workspaceId: req.workspaceId,
    membershipId: req.params.membershipId,
    actorUserId: req.user.id,
  });

  res.json({
    success: true,
    message: "Membership approved successfully.",
    data: membership,
  });
}

export async function rejectMembershipController(req, res) {
  const { reason } = rejectMembershipSchema.parse(req.body);

  const membership = await rejectMembership({
    workspaceId: req.workspaceId,
    membershipId: req.params.membershipId,
    actorUserId: req.user.id,
    reason,
  });

  res.json({
    success: true,
    message: "Membership request rejected.",
    data: membership,
  });
}
