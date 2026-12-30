-- CreateEnum
CREATE TYPE "ExpenseCurrency" AS ENUM ('ALL', 'EUR');

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "amount_eur_cents" INTEGER,
ADD COLUMN     "currency" "ExpenseCurrency" NOT NULL DEFAULT 'ALL',
ADD COLUMN     "eur_rate" INTEGER;

