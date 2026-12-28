import { getDashboardOverview } from "./analytics.service.js";
import { analyticsParamsSchema } from "./analytics.validation.js";

export async function dashboardOverviewController(req, res) {
  analyticsParamsSchema.parse(req.params);

  const data = await getDashboardOverview({
    workspaceId: req.workspaceId,
  });

  res.json({
    success: true,
    data,
  });
}
