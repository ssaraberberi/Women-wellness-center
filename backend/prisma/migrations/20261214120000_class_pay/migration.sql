-- AlterTable
ALTER TABLE "studio_settings" ADD COLUMN "class_pay" INTEGER NOT NULL DEFAULT 1500;

-- AlterTable
ALTER TABLE "staff_payouts" ALTER COLUMN "created_by_id" DROP NOT NULL,
ADD COLUMN "session_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "staff_payouts_session_id_key" ON "staff_payouts"("session_id");

-- AddForeignKey
ALTER TABLE "staff_payouts" ADD CONSTRAINT "staff_payouts_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "class_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Pay already entered by hand for a class: link it to that class, so the app
-- does not add it a second time. Only where it is unambiguous: same instructor,
-- same day, the class pay, and her only booked class that day.
WITH booked AS (
  SELECT s.id, s.instructor_id, (s.starts_at AT TIME ZONE 'Europe/Tirane')::date AS day
  FROM class_sessions s
  WHERE s.instructor_id IS NOT NULL AND s.status <> 'CANCELLED'
    AND EXISTS (SELECT 1 FROM class_bookings b WHERE b.session_id = s.id AND b.status = 'BOOKED')
), single AS (
  SELECT instructor_id, day, min(id::text)::uuid AS id FROM booked GROUP BY instructor_id, day HAVING count(*) = 1
), manual AS (
  SELECT p.id, p.staff_id, p.paid_on FROM staff_payouts p
  WHERE p.session_id IS NULL AND p.amount = 1500
    AND (SELECT count(*) FROM staff_payouts q WHERE q.session_id IS NULL AND q.amount = 1500 AND q.staff_id = p.staff_id AND q.paid_on = p.paid_on) = 1
)
UPDATE staff_payouts p SET session_id = single.id
FROM manual JOIN single ON single.instructor_id = manual.staff_id AND single.day = manual.paid_on
WHERE p.id = manual.id;
