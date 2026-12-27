import { z } from "zod";

export const createInvitationSchema = z.object({
  expiresInDays: z.coerce.number().int().min(1).max(30).default(7),
  maxUses: z.coerce.number().int().min(1).max(100).default(1),
  requiresApproval: z.boolean().default(false),
});

export const acceptInvitationSchema = z.object({
  token: z.string().min(32).max(256),
});
