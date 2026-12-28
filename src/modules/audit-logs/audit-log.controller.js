import { asyncHandler } from "../../utils/async-handler.js";
import { getAuditLogs } from "./audit-log.service.js";
import { auditLogQuerySchema } from "./audit-log.validation.js";

export const getAuditLogsController = asyncHandler(async (req, res) => {
  const filters = auditLogQuerySchema.parse(req.query);

  const result = await getAuditLogs({
    workspaceId: req.workspaceId,
    filters,
  });

  res.status(200).json({
    success: true,
    message: "Audit logs retrieved successfully.",
    ...result,
  });
});
