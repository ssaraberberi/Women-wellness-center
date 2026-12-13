-- CreateEnum
CREATE TYPE "PayoutMethod" AS ENUM ('CASH', 'BANK');

-- CreateTable
CREATE TABLE "staff_payouts" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "paid_on" DATE NOT NULL,
    "method" "PayoutMethod" NOT NULL DEFAULT 'CASH',
    "note" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "staff_payouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "staff_payouts_paid_on_idx" ON "staff_payouts"("paid_on");

-- CreateIndex
CREATE INDEX "staff_payouts_staff_id_paid_on_idx" ON "staff_payouts"("staff_id", "paid_on");

-- AddForeignKey
ALTER TABLE "staff_payouts" ADD CONSTRAINT "staff_payouts_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_profiles"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;
