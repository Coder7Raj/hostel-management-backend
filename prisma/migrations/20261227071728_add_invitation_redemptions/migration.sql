/*
  Warnings:

  - The values [CHOCOLATE] on the enum `ExpenseCategory` will be removed. If these variants are still used in the database, this will fail.
  - The values [CHOCOLATE_EXPENSE] on the enum `GroupFundType` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "ExpenseCategory_new" AS ENUM ('AUNTY', 'WOOD', 'DETERGENT', 'OTHER');
ALTER TABLE "Expense" ALTER COLUMN "category" TYPE "ExpenseCategory_new" USING ("category"::text::"ExpenseCategory_new");
ALTER TYPE "ExpenseCategory" RENAME TO "ExpenseCategory_old";
ALTER TYPE "ExpenseCategory_new" RENAME TO "ExpenseCategory";
DROP TYPE "public"."ExpenseCategory_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "GroupFundType_new" AS ENUM ('RICE_SALE_INCOME', 'GROUP_ADJUSTMENT', 'CARRY_FORWARD');
ALTER TABLE "GroupFundTransaction" ALTER COLUMN "type" TYPE "GroupFundType_new" USING ("type"::text::"GroupFundType_new");
ALTER TYPE "GroupFundType" RENAME TO "GroupFundType_old";
ALTER TYPE "GroupFundType_new" RENAME TO "GroupFundType";
DROP TYPE "public"."GroupFundType_old";
COMMIT;

-- CreateTable
CREATE TABLE "InvitationRedemption" (
    "id" UUID NOT NULL,
    "invitationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "membershipId" UUID,
    "redeemedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvitationRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InvitationRedemption_userId_idx" ON "InvitationRedemption"("userId");

-- CreateIndex
CREATE INDEX "InvitationRedemption_membershipId_idx" ON "InvitationRedemption"("membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "InvitationRedemption_invitationId_userId_key" ON "InvitationRedemption"("invitationId", "userId");

-- AddForeignKey
ALTER TABLE "InvitationRedemption" ADD CONSTRAINT "InvitationRedemption_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "Invitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvitationRedemption" ADD CONSTRAINT "InvitationRedemption_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvitationRedemption" ADD CONSTRAINT "InvitationRedemption_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE SET NULL ON UPDATE CASCADE;
