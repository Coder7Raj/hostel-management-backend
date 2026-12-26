-- CreateEnum
CREATE TYPE "WorkspaceStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('PENDING', 'ACTIVE', 'INACTIVE', 'LEFT');

-- CreateEnum
CREATE TYPE "WorkspaceRole" AS ENUM ('MAIN_ADMIN', 'MEAL_MANAGER', 'RICE_MANAGER', 'RESIDENT');

-- CreateEnum
CREATE TYPE "ManagerType" AS ENUM ('MEAL', 'RICE');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('ACTIVE', 'DISABLED', 'EXPIRED', 'EXHAUSTED');

-- CreateEnum
CREATE TYPE "CycleStatus" AS ENUM ('DRAFT', 'OPEN', 'READY_FOR_REVIEW', 'CLOSED', 'REOPENED');

-- CreateEnum
CREATE TYPE "MealCategory" AS ENUM ('FULL_PLAN_1', 'FULL_PLAN_2', 'HALF_PLAN_1', 'HALF_PLAN_2', 'OFF');

-- CreateEnum
CREATE TYPE "MealPublicationStatus" AS ENUM ('DRAFT', 'REVIEW', 'PUBLISHED', 'LOCKED');

-- CreateEnum
CREATE TYPE "MealSession" AS ENUM ('BREAKFAST', 'LUNCH', 'DINNER');

-- CreateEnum
CREATE TYPE "MoneyTransactionType" AS ENUM ('DEPOSIT', 'WITHDRAWAL', 'MEAL_COST', 'EXPENSE_ALLOCATION', 'REFUND', 'ADJUSTMENT', 'SETTLEMENT', 'CARRY_FORWARD');

-- CreateEnum
CREATE TYPE "RiceTransactionType" AS ENUM ('DEPOSIT', 'CONSUMPTION', 'ADJUSTMENT', 'SETTLEMENT', 'CARRY_FORWARD');

-- CreateEnum
CREATE TYPE "RiceStatus" AS ENUM ('SUFFICIENT', 'LOW', 'OWED');

-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('AUNTY', 'WOOD', 'DETERGENT', 'OTHER', 'CHOCOLATE');

-- CreateEnum
CREATE TYPE "GroupFundType" AS ENUM ('RICE_SALE_INCOME', 'CHOCOLATE_EXPENSE', 'GROUP_ADJUSTMENT', 'CARRY_FORWARD');

-- CreateEnum
CREATE TYPE "RiceSettlementMethod" AS ENUM ('PHYSICAL', 'CASH');

-- CreateEnum
CREATE TYPE "SettlementStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "AttachmentCategory" AS ENUM ('PROFILE_IMAGE', 'PAYMENT_PROOF', 'SETTLEMENT_PROOF', 'EXPENSE_RECEIPT', 'OTHER');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'ADJUST', 'PUBLISH', 'LOCK', 'CLOSE', 'REOPEN', 'SETTLE', 'ASSIGN', 'INVITE', 'JOIN', 'LEAVE');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "phone" TEXT,
    "emailVerifiedAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Workspace" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Dhaka',
    "currency" TEXT NOT NULL DEFAULT 'BDT',
    "status" "WorkspaceStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Membership" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "status" "MembershipStatus" NOT NULL DEFAULT 'PENDING',
    "officialJoiningDate" TIMESTAMP(3),
    "firstMealDate" TIMESTAMP(3),
    "officialLeavingDate" TIMESTAMP(3),
    "lastMealDate" TIMESTAMP(3),
    "joinedAt" TIMESTAMP(3),
    "leftAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipRole" (
    "id" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "role" "WorkspaceRole" NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assignedById" UUID,

    CONSTRAINT "MembershipRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshSession" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invitation" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'ACTIVE',
    "maxUses" INTEGER NOT NULL DEFAULT 1,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disabledAt" TIMESTAMP(3),

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManagerAssignment" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "managerType" "ManagerType" NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "assignedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ManagerAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonthlyCycle" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "status" "CycleStatus" NOT NULL DEFAULT 'DRAFT',
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "closedById" UUID,
    "reopenedAt" TIMESTAMP(3),
    "reopenedById" UUID,
    "reopenReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MonthlyCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealPlan" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "mealDate" TIMESTAMP(3) NOT NULL,
    "category" "MealCategory" NOT NULL,
    "breakfast" BOOLEAN NOT NULL,
    "lunch" BOOLEAN NOT NULL,
    "dinner" BOOLEAN NOT NULL,
    "fde" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "status" "MealPublicationStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "publishedById" UUID,
    "correctionReason" TEXT,
    "correctedAt" TIMESTAMP(3),
    "correctedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" UUID,

    CONSTRAINT "MealPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketEntry" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "purchaseDate" TIMESTAMP(3) NOT NULL,
    "receiptFileId" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MoneyTransaction" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "type" "MoneyTransactionType" NOT NULL,
    "signedAmount" DECIMAL(14,2) NOT NULL,
    "description" TEXT,
    "transactionDate" TIMESTAMP(3) NOT NULL,
    "originalTransactionId" UUID,
    "correctionReason" TEXT,
    "actorUserId" UUID,
    "proofFileId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MoneyTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RiceTransaction" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "type" "RiceTransactionType" NOT NULL,
    "signedBowls" DECIMAL(12,2) NOT NULL,
    "depositKg" DECIMAL(12,3),
    "session" "MealSession",
    "plannedBowls" DECIMAL(12,2),
    "actualBowls" DECIMAL(12,2),
    "riceStatus" "RiceStatus",
    "transactionDate" TIMESTAMP(3) NOT NULL,
    "description" TEXT,
    "originalTransactionId" UUID,
    "correctionReason" TEXT,
    "actorUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiceTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "category" "ExpenseCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "totalAmount" DECIMAL(14,2) NOT NULL,
    "expenseDate" TIMESTAMP(3) NOT NULL,
    "receiptFileId" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseAllocation" (
    "id" UUID NOT NULL,
    "expenseId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "eligibilitySnapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RiceSale" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "quantityKg" DECIMAL(12,3) NOT NULL,
    "pricePerKg" DECIMAL(14,2) NOT NULL,
    "totalIncome" DECIMAL(14,2) NOT NULL,
    "saleDate" TIMESTAMP(3) NOT NULL,
    "buyer" TEXT,
    "notes" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiceSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupFundTransaction" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "type" "GroupFundType" NOT NULL,
    "signedAmount" DECIMAL(14,2) NOT NULL,
    "description" TEXT,
    "transactionDate" TIMESTAMP(3) NOT NULL,
    "riceSaleId" UUID,
    "actorId" UUID NOT NULL,
    "receiptFileId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupFundTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResidentSettlement" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "status" "SettlementStatus" NOT NULL DEFAULT 'PENDING',
    "moneyBalance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "riceBalanceBowls" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "riceMethod" "RiceSettlementMethod",
    "riceQuantityKg" DECIMAL(12,3),
    "ricePricePerKg" DECIMAL(14,2),
    "riceCashAmount" DECIMAL(14,2),
    "moneySettledAmount" DECIMAL(14,2),
    "riceSettledBowls" DECIMAL(12,2),
    "confirmedById" UUID,
    "confirmedAt" TIMESTAMP(3),
    "notes" TEXT,
    "proofFileId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResidentSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonthlyAccountSnapshot" (
    "id" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "openingMoneyBalance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "closingMoneyBalance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "openingRiceBowls" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "closingRiceBowls" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalFde" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "mealRate" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "mealCost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MonthlyAccountSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "uploadedById" UUID NOT NULL,
    "gridFsFileId" TEXT NOT NULL,
    "bucketName" TEXT NOT NULL DEFAULT 'uploads',
    "originalName" TEXT NOT NULL,
    "storedName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "category" "AttachmentCategory" NOT NULL,
    "checksum" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "membershipId" UUID,
    "actorUserId" UUID,
    "action" "AuditAction" NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "oldValues" JSONB,
    "newValues" JSONB,
    "reason" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_phone_idx" ON "User"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "Workspace_slug_key" ON "Workspace"("slug");

-- CreateIndex
CREATE INDEX "Workspace_createdById_idx" ON "Workspace"("createdById");

-- CreateIndex
CREATE INDEX "Workspace_status_idx" ON "Workspace"("status");

-- CreateIndex
CREATE INDEX "Membership_workspaceId_status_idx" ON "Membership"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "Membership_userId_idx" ON "Membership"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_workspaceId_userId_key" ON "Membership"("workspaceId", "userId");

-- CreateIndex
CREATE INDEX "MembershipRole_membershipId_idx" ON "MembershipRole"("membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipRole_membershipId_role_key" ON "MembershipRole"("membershipId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshSession_tokenHash_key" ON "RefreshSession"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshSession_userId_expiresAt_idx" ON "RefreshSession"("userId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_tokenHash_key" ON "Invitation"("tokenHash");

-- CreateIndex
CREATE INDEX "Invitation_workspaceId_status_idx" ON "Invitation"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "Invitation_expiresAt_idx" ON "Invitation"("expiresAt");

-- CreateIndex
CREATE INDEX "ManagerAssignment_workspaceId_managerType_effectiveFrom_idx" ON "ManagerAssignment"("workspaceId", "managerType", "effectiveFrom");

-- CreateIndex
CREATE INDEX "ManagerAssignment_membershipId_idx" ON "ManagerAssignment"("membershipId");

-- CreateIndex
CREATE INDEX "MonthlyCycle_workspaceId_status_idx" ON "MonthlyCycle"("workspaceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MonthlyCycle_workspaceId_year_month_key" ON "MonthlyCycle"("workspaceId", "year", "month");

-- CreateIndex
CREATE INDEX "MealPlan_workspaceId_mealDate_idx" ON "MealPlan"("workspaceId", "mealDate");

-- CreateIndex
CREATE INDEX "MealPlan_cycleId_mealDate_idx" ON "MealPlan"("cycleId", "mealDate");

-- CreateIndex
CREATE INDEX "MealPlan_membershipId_mealDate_idx" ON "MealPlan"("membershipId", "mealDate");

-- CreateIndex
CREATE UNIQUE INDEX "MealPlan_membershipId_mealDate_key" ON "MealPlan"("membershipId", "mealDate");

-- CreateIndex
CREATE INDEX "MarketEntry_workspaceId_purchaseDate_idx" ON "MarketEntry"("workspaceId", "purchaseDate");

-- CreateIndex
CREATE INDEX "MarketEntry_cycleId_idx" ON "MarketEntry"("cycleId");

-- CreateIndex
CREATE INDEX "MoneyTransaction_workspaceId_membershipId_transactionDate_idx" ON "MoneyTransaction"("workspaceId", "membershipId", "transactionDate");

-- CreateIndex
CREATE INDEX "MoneyTransaction_cycleId_membershipId_idx" ON "MoneyTransaction"("cycleId", "membershipId");

-- CreateIndex
CREATE INDEX "MoneyTransaction_originalTransactionId_idx" ON "MoneyTransaction"("originalTransactionId");

-- CreateIndex
CREATE INDEX "RiceTransaction_workspaceId_membershipId_transactionDate_idx" ON "RiceTransaction"("workspaceId", "membershipId", "transactionDate");

-- CreateIndex
CREATE INDEX "RiceTransaction_cycleId_membershipId_idx" ON "RiceTransaction"("cycleId", "membershipId");

-- CreateIndex
CREATE INDEX "RiceTransaction_originalTransactionId_idx" ON "RiceTransaction"("originalTransactionId");

-- CreateIndex
CREATE INDEX "Expense_workspaceId_cycleId_category_idx" ON "Expense"("workspaceId", "cycleId", "category");

-- CreateIndex
CREATE INDEX "ExpenseAllocation_membershipId_idx" ON "ExpenseAllocation"("membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseAllocation_expenseId_membershipId_key" ON "ExpenseAllocation"("expenseId", "membershipId");

-- CreateIndex
CREATE INDEX "RiceSale_workspaceId_cycleId_idx" ON "RiceSale"("workspaceId", "cycleId");

-- CreateIndex
CREATE INDEX "GroupFundTransaction_workspaceId_cycleId_idx" ON "GroupFundTransaction"("workspaceId", "cycleId");

-- CreateIndex
CREATE INDEX "ResidentSettlement_workspaceId_membershipId_idx" ON "ResidentSettlement"("workspaceId", "membershipId");

-- CreateIndex
CREATE INDEX "ResidentSettlement_cycleId_status_idx" ON "ResidentSettlement"("cycleId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MonthlyAccountSnapshot_cycleId_membershipId_key" ON "MonthlyAccountSnapshot"("cycleId", "membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_gridFsFileId_key" ON "Attachment"("gridFsFileId");

-- CreateIndex
CREATE INDEX "Attachment_workspaceId_category_idx" ON "Attachment"("workspaceId", "category");

-- CreateIndex
CREATE INDEX "Attachment_uploadedById_idx" ON "Attachment"("uploadedById");

-- CreateIndex
CREATE INDEX "AuditLog_workspaceId_createdAt_idx" ON "AuditLog"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_workspaceId_entityType_entityId_idx" ON "AuditLog"("workspaceId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_idx" ON "AuditLog"("actorUserId");

-- CreateIndex
CREATE INDEX "Notification_membershipId_isRead_createdAt_idx" ON "Notification"("membershipId", "isRead", "createdAt");

-- AddForeignKey
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipRole" ADD CONSTRAINT "MembershipRole_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagerAssignment" ADD CONSTRAINT "ManagerAssignment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagerAssignment" ADD CONSTRAINT "ManagerAssignment_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthlyCycle" ADD CONSTRAINT "MonthlyCycle_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealPlan" ADD CONSTRAINT "MealPlan_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealPlan" ADD CONSTRAINT "MealPlan_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MonthlyCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealPlan" ADD CONSTRAINT "MealPlan_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketEntry" ADD CONSTRAINT "MarketEntry_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketEntry" ADD CONSTRAINT "MarketEntry_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MonthlyCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoneyTransaction" ADD CONSTRAINT "MoneyTransaction_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoneyTransaction" ADD CONSTRAINT "MoneyTransaction_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MonthlyCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoneyTransaction" ADD CONSTRAINT "MoneyTransaction_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoneyTransaction" ADD CONSTRAINT "MoneyTransaction_originalTransactionId_fkey" FOREIGN KEY ("originalTransactionId") REFERENCES "MoneyTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiceTransaction" ADD CONSTRAINT "RiceTransaction_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiceTransaction" ADD CONSTRAINT "RiceTransaction_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MonthlyCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiceTransaction" ADD CONSTRAINT "RiceTransaction_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiceTransaction" ADD CONSTRAINT "RiceTransaction_originalTransactionId_fkey" FOREIGN KEY ("originalTransactionId") REFERENCES "RiceTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MonthlyCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseAllocation" ADD CONSTRAINT "ExpenseAllocation_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseAllocation" ADD CONSTRAINT "ExpenseAllocation_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiceSale" ADD CONSTRAINT "RiceSale_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiceSale" ADD CONSTRAINT "RiceSale_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MonthlyCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiceSale" ADD CONSTRAINT "RiceSale_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupFundTransaction" ADD CONSTRAINT "GroupFundTransaction_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupFundTransaction" ADD CONSTRAINT "GroupFundTransaction_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MonthlyCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupFundTransaction" ADD CONSTRAINT "GroupFundTransaction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResidentSettlement" ADD CONSTRAINT "ResidentSettlement_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResidentSettlement" ADD CONSTRAINT "ResidentSettlement_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MonthlyCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResidentSettlement" ADD CONSTRAINT "ResidentSettlement_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthlyAccountSnapshot" ADD CONSTRAINT "MonthlyAccountSnapshot_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MonthlyCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthlyAccountSnapshot" ADD CONSTRAINT "MonthlyAccountSnapshot_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
