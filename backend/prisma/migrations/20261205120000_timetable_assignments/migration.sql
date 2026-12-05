-- CreateTable
CREATE TABLE "timetable_assignments" (
    "id" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "start_time" TEXT NOT NULL,
    "week" INTEGER NOT NULL,
    "instructor_id" UUID,
    "valid_until" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "timetable_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "timetable_assignments_weekday_start_time_week_key" ON "timetable_assignments"("weekday", "start_time", "week");

-- AddForeignKey
ALTER TABLE "timetable_assignments" ADD CONSTRAINT "timetable_assignments_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "staff_profiles"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

