import {
  cycleReportParamsSchema,
  reportQuerySchema,
  residentStatementParamsSchema,
} from "./reports.validation.js";

import {
  getExpenseReport,
  getMarketReport,
  getMealReport,
  getMonthlyOverview,
  getResidentStatement,
  getRiceReport,
  getSettlementReport,
} from "./reports.service.js";

export async function monthlyOverviewController(req, res) {
  const { cycleId } = cycleReportParamsSchema.parse(req.params);

  const data = await getMonthlyOverview({
    workspaceId: req.workspaceId,
    cycleId,
  });

  res.json({ success: true, data });
}

export async function residentStatementController(req, res) {
  const { cycleId, membershipId } = residentStatementParamsSchema.parse(
    req.params,
  );

  const data = await getResidentStatement({
    workspaceId: req.workspaceId,
    cycleId,
    membershipId,
  });

  res.json({ success: true, data });
}

export async function mealReportController(req, res) {
  const { cycleId } = cycleReportParamsSchema.parse(req.params);

  const data = await getMealReport({
    workspaceId: req.workspaceId,
    cycleId,
  });

  res.json({ success: true, data });
}

export async function marketReportController(req, res) {
  const { cycleId } = cycleReportParamsSchema.parse(req.params);
  const query = reportQuerySchema.parse(req.query);

  const data = await getMarketReport({
    workspaceId: req.workspaceId,
    cycleId,
    query,
  });

  res.json({ success: true, data });
}

export async function expenseReportController(req, res) {
  const { cycleId } = cycleReportParamsSchema.parse(req.params);

  const data = await getExpenseReport({
    workspaceId: req.workspaceId,
    cycleId,
  });

  res.json({ success: true, data });
}

export async function riceReportController(req, res) {
  const { cycleId } = cycleReportParamsSchema.parse(req.params);

  const data = await getRiceReport({
    workspaceId: req.workspaceId,
    cycleId,
  });

  res.json({ success: true, data });
}

export async function settlementReportController(req, res) {
  const { cycleId } = cycleReportParamsSchema.parse(req.params);

  const data = await getSettlementReport({
    workspaceId: req.workspaceId,
    cycleId,
  });

  res.json({ success: true, data });
}
