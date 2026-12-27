-- CreateEnum
CREATE TYPE "MonthlyCycleStatus" AS ENUM ('DRAFT', 'OPEN', 'READY_FOR_REVIEW', 'CLOSED', 'REOPENED');

-- AlterTable
ALTER TABLE "MonthlyCycle" ADD COLUMN     "closeVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "openedAt" TIMESTAMP(3),
ADD COLUMN     "openedById" UUID,
ADD COLUMN     "readyAt" TIMESTAMP(3),
ADD COLUMN     "readyById" UUID,
ADD COLUMN     "reopenCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "MonthlyCycleEvent" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MonthlyCycleEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MonthlyCycleEvent_workspaceId_cycleId_createdAt_idx" ON "MonthlyCycleEvent"("workspaceId", "cycleId", "createdAt");

-- CreateIndex
CREATE INDEX "MonthlyCycleEvent_actorUserId_idx" ON "MonthlyCycleEvent"("actorUserId");

-- AddForeignKey
ALTER TABLE "MonthlyCycleEvent" ADD CONSTRAINT "MonthlyCycleEvent_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MonthlyCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
