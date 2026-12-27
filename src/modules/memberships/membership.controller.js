import { listMembers, updateMembership } from "./membership.service.js";
import { updateMembershipSchema } from "./membership.validation.js";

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
