import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

import {
  getExpenseReport,
  getMarketReport,
  getMealReport,
  getMonthlyOverview,
  getResidentStatement,
  getRiceReport,
  getSettlementReport,
} from "./reports.service.js";

const reportHandlers = {
  overview: getMonthlyOverview,
  statement: getResidentStatement,
  meals: getMealReport,
  market: getMarketReport,
  expenses: getExpenseReport,
  rice: getRiceReport,
  settlements: getSettlementReport,
};

export async function getExportData({
  reportType,
  workspaceId,
  cycleId,
  membershipId,
  query = {},
}) {
  const handler = reportHandlers[reportType];

  if (!handler) {
    const error = new Error("Unsupported report type.");
    error.statusCode = 400;
    throw error;
  }

  const args = { workspaceId, cycleId };

  if (reportType === "statement") {
    if (!membershipId) {
      const error = new Error(
        "Membership ID is required for resident statements.",
      );
      error.statusCode = 400;
      throw error;
    }

    args.membershipId = membershipId;
  }

  if (reportType === "market") {
    args.query = query;
  }

  return handler(args);
}

function flattenObject(value, prefix = "", rows = []) {
  if (value === null || value === undefined) {
    rows.push({ field: prefix || "value", value: "" });
    return rows;
  }

  if (value instanceof Date) {
    rows.push({ field: prefix || "value", value: value.toISOString() });
    return rows;
  }

  if (typeof value === "bigint") {
    rows.push({ field: prefix || "value", value: value.toString() });
    return rows;
  }

  if (typeof value !== "object") {
    rows.push({ field: prefix || "value", value: String(value) });
    return rows;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      rows.push({ field: prefix || "value", value: "[]" });
      return rows;
    }

    value.forEach((item, index) => {
      flattenObject(item, `${prefix}[${index + 1}]`, rows);
    });

    return rows;
  }

  const entries = Object.entries(value);

  if (entries.length === 0) {
    rows.push({ field: prefix || "value", value: "{}" });
    return rows;
  }

  for (const [key, item] of entries) {
    const nextPrefix = prefix ? `${prefix}.${key}` : key;
    flattenObject(item, nextPrefix, rows);
  }

  return rows;
}

function escapeCsv(value) {
  const text = String(value ?? "");
  return `"${text.replaceAll('"', '""')}"`;
}

export function createCsv(data) {
  const rows = flattenObject(data);

  return [
    "Field,Value",
    ...rows.map((row) => `${escapeCsv(row.field)},${escapeCsv(row.value)}`),
  ].join("\r\n");
}

export async function createExcel(data, title) {
  const workbook = new ExcelJS.Workbook();

  workbook.creator = "Hostel Management System";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Report");

  sheet.columns = [
    { header: "Field", key: "field", width: 45 },
    { header: "Value", key: "value", width: 60 },
  ];

  sheet.mergeCells("A1:B1");
  sheet.getCell("A1").value = title;
  sheet.getCell("A1").font = {
    bold: true,
    size: 16,
  };

  sheet.getRow(2).values = ["Field", "Value"];
  sheet.getRow(2).font = { bold: true };

  const rows = flattenObject(data);

  for (const row of rows) {
    sheet.addRow(row);
  }

  sheet.views = [{ state: "frozen", ySplit: 2 }];
  sheet.autoFilter = {
    from: "A2",
    to: "B2",
  };

  return workbook.xlsx.writeBuffer();
}

export function createPdf(data, title) {
  const doc = new PDFDocument({
    size: "A4",
    margin: 45,
    bufferPages: true,
    info: {
      Title: title,
      Author: "Hostel Management System",
    },
  });

  doc.fontSize(18).font("Helvetica-Bold").text(title);
  doc.moveDown(0.5);

  doc
    .fontSize(9)
    .font("Helvetica")
    .fillColor("#555555")
    .text(`Generated: ${new Date().toISOString()}`);

  doc.moveDown();
  doc.strokeColor("#cccccc").moveTo(45, doc.y).lineTo(550, doc.y).stroke();

  doc.moveDown();

  const rows = flattenObject(data);

  for (const row of rows) {
    const label = row.field;
    const value = row.value;

    if (doc.y > 740) {
      doc.addPage();
    }

    doc
      .font("Helvetica-Bold")
      .fontSize(8)
      .fillColor("#222222")
      .text(label, { continued: true, width: 190 });

    doc.font("Helvetica").fontSize(8).fillColor("#333333").text(`  ${value}`, {
      width: 330,
    });

    doc.moveDown(0.25);
  }

  doc.end();

  return doc;
}
