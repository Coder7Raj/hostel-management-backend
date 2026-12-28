import { z } from "zod";

export const analyticsParamsSchema = z.object({
  workspaceId: z.string().uuid("A valid workspace ID is required."),
});
