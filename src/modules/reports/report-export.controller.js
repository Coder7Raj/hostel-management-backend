import { z } from "zod";
import { asyncHandler } from "../../utils/async-handler.js";
import { HttpError } from "../../utils/http-error.js";

import {
  createCsv,
  createExcel,
  createPdf,
  getExportData,
} from "./report-export.service.js";

const paramsSchema = z.object({
  cycleId: z.string().uuid(),
  reportType: z.enum([
    "overview",
    "statement",
    "meals",
    "market",
    "expenses",
    "rice",
    "settlements",
  ]),
});

const querySchema = z.object({
  format: z.enum(["pdf", "xlsx", "csv"]),
  membershipId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

const permissions = {
  overview: ["MAIN_ADMIN"],
  statement: ["MAIN_ADMIN", "MEAL_MANAGER", "RICE_MANAGER", "RESIDENT"],
  meals: ["MAIN_ADMIN", "MEAL_MANAGER", "RESIDENT"],
  market: ["MAIN_ADMIN", "MEAL_MANAGER", "RESIDENT"],
  expenses: ["MAIN_ADMIN", "MEAL_MANAGER", "RESIDENT"],
  rice: ["MAIN_ADMIN", "RICE_MANAGER", "RESIDENT"],
  settlements: ["MAIN_ADMIN"],
};

export const exportReport = asyncHandler(async (req, res) => {
  const params = paramsSchema.parse(req.params);
  const query = querySchema.parse(req.query);

  const allowedRoles = permissions[params.reportType];

  if (!req.roles?.some((role) => allowedRoles.includes(role))) {
    throw new HttpError(
      403,
      "You do not have permission to export this report.",
    );
  }

  const data = await getExportData({
    reportType: params.reportType,
    workspaceId: req.workspaceId,
    cycleId: params.cycleId,
    membershipId: query.membershipId,
    query: {
      page: query.page ?? 1,
      limit: query.limit ?? 100,
      from: query.from,
      to: query.to,
    },
  });

  const title = `${params.reportType.toUpperCase()} REPORT`;
  const filename = `${params.reportType}-${params.cycleId}`;

  if (query.format === "csv") {
    const csv = createCsv(data);

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${filename}.csv"`,
    );

    return res.status(200).send(`\uFEFF${csv}`);
  }

  if (query.format === "xlsx") {
    const buffer = await createExcel(data, title);

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${filename}.xlsx"`,
    );

    return res.status(200).send(Buffer.from(buffer));
  }

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${filename}.pdf"`,
  );

  const pdf = createPdf(data, title);
  pdf.pipe(res);
});
