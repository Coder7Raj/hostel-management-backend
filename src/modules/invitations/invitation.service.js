import { Prisma } from "@prisma/client";
import crypto from "node:crypto";
import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";

const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

const generateToken = () => crypto.randomBytes(32).toString("hex");

export async function createInvitation({
  workspaceId,
  createdById,
  expiresInDays,
  maxUses,
  requiresApproval,
}) {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000);

  const invitation = await prisma.invitation.create({
    data: {
      workspaceId,
      createdById,
      tokenHash: hashToken(token),
      status: "ACTIVE",
      maxUses,
      usedCount: 0,
      expiresAt,
      requiresApproval,
    },
    select: {
      id: true,
      workspaceId: true,
      status: true,
      maxUses: true,
      usedCount: true,
      expiresAt: true,
      requiresApproval: true,
      createdAt: true,
    },
  });

  const frontendUrl = process.env.FRONTEND_URL;

  return {
    invitation,
    token,
    invitationUrl: `${frontendUrl}/join?token=${encodeURIComponent(token)}`,
  };
}

export async function listInvitations(workspaceId) {
  await prisma.invitation.updateMany({
    where: {
      workspaceId,
      status: "ACTIVE",
      expiresAt: { lte: new Date() },
    },
    data: {
      status: "EXPIRED",
    },
  });
  const invitations = await prisma.invitation.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      status: true,
      maxUses: true,
      usedCount: true,
      expiresAt: true,
      requiresApproval: true,
      createdAt: true,
      disabledAt: true,
      redemptions: {
        select: {
          redeemedAt: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: { redeemedAt: "desc" },
      },
    },
  });

  const now = new Date();

  return invitations.map((invitation) => ({
    ...invitation,
    status:
      invitation.status === "ACTIVE" && invitation.expiresAt <= now
        ? "EXPIRED"
        : invitation.status,
  }));
}

export async function disableInvitation({ workspaceId, invitationId }) {
  const result = await prisma.invitation.updateMany({
    where: {
      id: invitationId,
      workspaceId,
      status: "ACTIVE",
    },
    data: {
      status: "DISABLED",
      disabledAt: new Date(),
    },
  });

  if (result.count === 0) {
    throw new HttpError(404, "Active invitation not found in this workspace.");
  }

  return { message: "Invitation disabled successfully." };
}

export async function acceptInvitation({ token, userId }) {
  const tokenHash = hashToken(token);
  const now = new Date();

  return prisma.$transaction(
    async (tx) => {
      const invitation = await tx.invitation.findUnique({
        where: { tokenHash },
        include: {
          workspace: {
            select: {
              id: true,
              name: true,
              status: true,
            },
          },
        },
      });

      if (!invitation) {
        throw new HttpError(404, "Invalid invitation link.");
      }

      if (invitation.status !== "ACTIVE") {
        throw new HttpError(400, "This invitation is no longer active.");
      }

      if (invitation.expiresAt <= now) {
        await tx.invitation.update({
          where: { id: invitation.id },
          data: { status: "EXPIRED" },
        });

        throw new HttpError(400, "This invitation has expired.");
      }

      if (invitation.usedCount >= invitation.maxUses) {
        await tx.invitation.update({
          where: { id: invitation.id },
          data: { status: "EXHAUSTED" },
        });

        throw new HttpError(
          400,
          "This invitation has reached its usage limit.",
        );
      }

      if (invitation.workspace.status !== "ACTIVE") {
        throw new HttpError(400, "This workspace is not active.");
      }

      const existingMembership = await tx.membership.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: invitation.workspaceId,
            userId,
          },
        },
      });

      if (existingMembership) {
        throw new HttpError(
          409,
          "You already have a membership record in this workspace.",
        );
      }

      // Atomic usage increment prevents concurrent over-redemption.
      const claimed = await tx.invitation.updateMany({
        where: {
          id: invitation.id,
          status: "ACTIVE",
          expiresAt: { gt: now },
          usedCount: { lt: invitation.maxUses },
        },
        data: {
          usedCount: { increment: 1 },
        },
      });

      if (claimed.count !== 1) {
        throw new HttpError(
          409,
          "This invitation was just used up. Please request another link.",
        );
      }

      const membershipStatus = invitation.requiresApproval
        ? "PENDING"
        : "ACTIVE";

      const membership = await tx.membership.create({
        data: {
          workspaceId: invitation.workspaceId,
          userId,
          status: membershipStatus,
          joinedAt: membershipStatus === "ACTIVE" ? now : null,
          roles: {
            create: {
              role: "RESIDENT",
              assignedById: invitation.createdById,
            },
          },
        },
        select: {
          id: true,
          status: true,
          workspaceId: true,
          userId: true,
        },
      });

      await tx.invitationRedemption.create({
        data: {
          invitationId: invitation.id,
          userId,
          membershipId: membership.id,
        },
      });

      if (invitation.usedCount + 1 >= invitation.maxUses) {
        await tx.invitation.update({
          where: { id: invitation.id },
          data: { status: "EXHAUSTED" },
        });
      }

      if (invitation.expiresAt <= now) {
        throw new HttpError(400, "This invitation has expired.");
      }

      if (invitation.usedCount >= invitation.maxUses) {
        throw new HttpError(
          400,
          "This invitation has reached its usage limit.",
        );
      }

      return {
        message: invitation.requiresApproval
          ? "Your request has been submitted for approval."
          : "You have successfully joined the workspace.",
        membership,
        workspace: invitation.workspace,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}
