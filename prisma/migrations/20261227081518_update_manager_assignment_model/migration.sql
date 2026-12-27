/*
  Warnings:

  - The values [MEAL,RICE] on the enum `ManagerType` will be removed. If these variants are still used in the database, this will fail.
  - Made the column `assignedById` on table `ManagerAssignment` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "ManagerType_new" AS ENUM ('MEAL_MANAGER', 'RICE_MANAGER');
ALTER TABLE "ManagerAssignment" ALTER COLUMN "managerType" TYPE "ManagerType_new" USING ("managerType"::text::"ManagerType_new");
ALTER TYPE "ManagerType" RENAME TO "ManagerType_old";
ALTER TYPE "ManagerType_new" RENAME TO "ManagerType";
DROP TYPE "public"."ManagerType_old";
COMMIT;

-- DropIndex
DROP INDEX "ManagerAssignment_membershipId_idx";

-- AlterTable
ALTER TABLE "ManagerAssignment" ALTER COLUMN "assignedById" SET NOT NULL;

-- CreateIndex
CREATE INDEX "ManagerAssignment_membershipId_managerType_idx" ON "ManagerAssignment"("membershipId", "managerType");
