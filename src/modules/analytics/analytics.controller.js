import {
  getDashboardOverview,
  getResidentAnalytics,
} from "./analytics.service.js";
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

export async function residentAnalyticsController(req, res) {
  analyticsParamsSchema.parse(req.params);
  const query = residentAnalyticsQuerySchema.parse(req.query);

  const data = await getResidentAnalytics({
    workspaceId: req.workspaceId,
    cycleId: query.cycleId,
  });

  res.json({
    success: true,
    data,
  });
}
