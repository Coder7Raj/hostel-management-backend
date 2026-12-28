import { z } from "zod";

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
    );
  }, "Invalid date.");

export const auditLogQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),

    action: z
      .enum([
        "CREATE",
        "UPDATE",
        "DELETE",
        "ADJUST",
        "PUBLISH",
        "LOCK",
        "CLOSE",
        "REOPEN",
        "SETTLE",
        "ASSIGN",
        "INVITE",
        "JOIN",
        "LEAVE",
      ])
      .optional(),

    entityType: z.string().trim().min(1).max(80).optional(),
    entityId: z.string().uuid().optional(),
    actorUserId: z.string().uuid().optional(),
    from: dateSchema.optional(),
    to: dateSchema.optional(),
  })
  .refine((data) => !data.from || !data.to || data.from <= data.to, {
    message: "'from' date must not be later than 'to' date.",
    path: ["from"],
  });
