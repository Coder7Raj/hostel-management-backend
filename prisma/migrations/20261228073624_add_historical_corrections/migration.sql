-- CreateTable
CREATE TABLE "MarketEntryCorrection" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "marketEntryId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "purchaseDate" TIMESTAMP(3) NOT NULL,
    "receiptFileId" TEXT,
    "reason" TEXT NOT NULL,
    "actorUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketEntryCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseCorrection" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "expenseId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "category" "ExpenseCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "totalAmount" DECIMAL(14,2) NOT NULL,
    "expenseDate" TIMESTAMP(3) NOT NULL,
    "receiptFileId" TEXT,
    "reason" TEXT NOT NULL,
    "actorUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseCorrectionAllocation" (
    "id" UUID NOT NULL,
    "expenseCorrectionId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "eligibilitySnapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseCorrectionAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MarketEntryCorrection_workspaceId_cycleId_idx" ON "MarketEntryCorrection"("workspaceId", "cycleId");

-- CreateIndex
CREATE INDEX "MarketEntryCorrection_marketEntryId_createdAt_idx" ON "MarketEntryCorrection"("marketEntryId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MarketEntryCorrection_marketEntryId_revision_key" ON "MarketEntryCorrection"("marketEntryId", "revision");

-- CreateIndex
CREATE INDEX "ExpenseCorrection_workspaceId_cycleId_idx" ON "ExpenseCorrection"("workspaceId", "cycleId");

-- CreateIndex
CREATE INDEX "ExpenseCorrection_expenseId_createdAt_idx" ON "ExpenseCorrection"("expenseId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseCorrection_expenseId_revision_key" ON "ExpenseCorrection"("expenseId", "revision");

-- CreateIndex
CREATE INDEX "ExpenseCorrectionAllocation_membershipId_idx" ON "ExpenseCorrectionAllocation"("membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseCorrectionAllocation_expenseCorrectionId_membershipI_key" ON "ExpenseCorrectionAllocation"("expenseCorrectionId", "membershipId");

-- AddForeignKey
ALTER TABLE "MarketEntryCorrection" ADD CONSTRAINT "MarketEntryCorrection_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketEntryCorrection" ADD CONSTRAINT "MarketEntryCorrection_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MonthlyCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketEntryCorrection" ADD CONSTRAINT "MarketEntryCorrection_marketEntryId_fkey" FOREIGN KEY ("marketEntryId") REFERENCES "MarketEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseCorrection" ADD CONSTRAINT "ExpenseCorrection_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseCorrection" ADD CONSTRAINT "ExpenseCorrection_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MonthlyCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseCorrection" ADD CONSTRAINT "ExpenseCorrection_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseCorrectionAllocation" ADD CONSTRAINT "ExpenseCorrectionAllocation_expenseCorrectionId_fkey" FOREIGN KEY ("expenseCorrectionId") REFERENCES "ExpenseCorrection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseCorrectionAllocation" ADD CONSTRAINT "ExpenseCorrectionAllocation_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
