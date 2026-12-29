import { z } from "zod";

export const notificationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  isRead: z.enum(["true", "false"]).optional(),
});

export const notificationIdSchema = z.object({
  notificationId: z.string().uuid("Invalid notification ID."),
});
