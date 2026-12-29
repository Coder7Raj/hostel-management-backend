import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/error-handler.js";
import analyticsRoutes from "./modules/analytics/analytics.routes.js";
import auditLogRoutes from "./modules/audit-logs/audit-log.routes.js";
import authRoutes from "./modules/auth/auth.routes.js";
import expenseRoutes from "./modules/expenses/expense.routes.js";
import financeRoutes from "./modules/finance/finance.routes.js";
import healthRoutes from "./modules/health/health.routes.js";
import invitationRoutes, {
  workspaceInvitationRouter,
} from "./modules/invitations/invitation.routes.js";
import managerAssignmentRoutes from "./modules/manager-assignments/manager-assignment.routes.js";
import mealPlanRoutes from "./modules/meal-plans/meal-plan.routes.js";
import membershipRoutes from "./modules/memberships/membership.routes.js";
import monthlyCycleRoutes from "./modules/monthly-cycles/monthly-cycle.routes.js";
import notificationRoutes from "./modules/notifications/notification.routes.js";
import reportExportRoutes from "./modules/reports/report-export.routes.js";
import reportsRoutes from "./modules/reports/reports.routes.js";
import riceRoutes from "./modules/rice/rice.routes.js";
import settlementRoutes from "./modules/settlements/settlement.routes.js";
import userRoutes from "./modules/users/user.routes.js";
import workspaceRoutes from "./modules/workspaces/workspace.routes.js";

const app = express();

app.disable("x-powered-by");

app.use(helmet());

app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
  }),
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

if (env.NODE_ENV !== "test") {
  app.use(morgan("dev"));
}

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Hostel Management API is running",
    version: "1.0.0",
  });
});

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/workspaces", workspaceRoutes);
app.use("/api/invitations", invitationRoutes);
app.use("/api/workspaces/:workspaceId/invitations", workspaceInvitationRouter);
app.use("/api/workspaces/:workspaceId/members", membershipRoutes);
app.use(
  "/api/workspaces/:workspaceId/manager-assignments",
  managerAssignmentRoutes,
);
app.use("/api/workspaces/:workspaceId/monthly-cycles", monthlyCycleRoutes);
app.use("/api/workspaces/:workspaceId/meal-plans", mealPlanRoutes);
app.use("/api/workspaces/:workspaceId/finance", financeRoutes);
app.use("/api/workspaces/:workspaceId/expenses", expenseRoutes);
app.use("/api/workspaces/:workspaceId/rice", riceRoutes);
app.use("/api/workspaces/:workspaceId/settlements", settlementRoutes);
app.use("/api/workspaces/:workspaceId/reports", reportsRoutes);
app.use("/api/workspaces/:workspaceId/reports", reportExportRoutes);
app.use("/api/workspaces/:workspaceId/audit-logs", auditLogRoutes);
app.use("/api/workspaces/:workspaceId/analytics", analyticsRoutes);
app.use("/api/workspaces/:workspaceId/notifications", notificationRoutes);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "API route not found.",
  });
});

app.use(errorHandler);

export default app;
