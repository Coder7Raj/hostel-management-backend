import {
  getDashboardOverview,
  getFinancialAnalytics,
  getMealAnalytics,
  getResidentAnalytics,
  getRiceAnalytics,
  getSettlementAnalytics,
} from "./analytics.service.js";

import {
  analyticsParamsSchema,
  financialAnalyticsQuerySchema,
  mealAnalyticsQuerySchema,
  residentAnalyticsQuerySchema,
  riceAnalyticsQuerySchema,
  settlementAnalyticsQuerySchema,
} from "./analytics.validation.js";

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

export async function financialAnalyticsController(req, res) {
  analyticsParamsSchema.parse(req.params);

  const query = financialAnalyticsQuerySchema.parse(req.query);

  const data = await getFinancialAnalytics({
    workspaceId: req.workspaceId,
    cycleId: query.cycleId,
    months: query.months,
  });

  res.json({
    success: true,
    data,
  });
}

export async function mealAnalyticsController(req, res) {
  analyticsParamsSchema.parse(req.params);

  const query = mealAnalyticsQuerySchema.parse(req.query);

  const data = await getMealAnalytics({
    workspaceId: req.workspaceId,
    cycleId: query.cycleId,
  });

  res.json({
    success: true,
    data,
  });
}

export async function riceAnalyticsController(req, res) {
  analyticsParamsSchema.parse(req.params);

  const query = riceAnalyticsQuerySchema.parse(req.query);

  const data = await getRiceAnalytics({
    workspaceId: req.workspaceId,
    cycleId: query.cycleId,
  });

  res.json({
    success: true,
    data,
  });
}

export async function settlementAnalyticsController(req, res) {
  analyticsParamsSchema.parse(req.params);

  const query = settlementAnalyticsQuerySchema.parse(req.query);

  const data = await getSettlementAnalytics({
    workspaceId: req.workspaceId,
    cycleId: query.cycleId,
    months: query.months,
  });

  res.json({
    success: true,
    data,
  });
}
