-- AlterTable
ALTER TABLE "MoneyTransaction" ADD COLUMN     "expenseAllocationId" UUID,
ADD COLUMN     "expenseCorrectionAllocationId" UUID;

-- AddForeignKey
ALTER TABLE "MoneyTransaction" ADD CONSTRAINT "MoneyTransaction_expenseAllocationId_fkey" FOREIGN KEY ("expenseAllocationId") REFERENCES "ExpenseAllocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoneyTransaction" ADD CONSTRAINT "MoneyTransaction_expenseCorrectionAllocationId_fkey" FOREIGN KEY ("expenseCorrectionAllocationId") REFERENCES "ExpenseCorrectionAllocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
