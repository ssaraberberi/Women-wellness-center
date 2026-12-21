-- Morning plans: a client who may book only classes starting in the morning hours.
ALTER TABLE "user_profiles" ADD COLUMN "morning_only" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "studio_settings" ADD COLUMN "morning_from" TEXT NOT NULL DEFAULT '07:00';
ALTER TABLE "studio_settings" ADD COLUMN "morning_until" TEXT NOT NULL DEFAULT '15:00';
