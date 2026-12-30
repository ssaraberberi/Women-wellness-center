-- CreateEnum
CREATE TYPE "PlannerPostType" AS ENUM ('PHOTO', 'CAROUSEL', 'REEL');

-- CreateEnum
CREATE TYPE "PlannerPostStatus" AS ENUM ('DRAFT', 'READY', 'SCHEDULED', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "PlannerCategory" AS ENUM ('PILATES', 'SPA', 'EDUCATIONAL', 'PROMOTIONS', 'LIFESTYLE');

-- CreateEnum
CREATE TYPE "PlannerMediaSource" AS ENUM ('UPLOAD', 'INSTAGRAM');

-- CreateTable
CREATE TABLE "planner_media" (
    "id" UUID NOT NULL,
    "source" "PlannerMediaSource" NOT NULL DEFAULT 'UPLOAD',
    "filename" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "size" INTEGER NOT NULL,
    "original" BYTEA NOT NULL,
    "preview" BYTEA,
    "preview_mime" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "planner_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planner_posts" (
    "id" UUID NOT NULL,
    "type" "PlannerPostType" NOT NULL DEFAULT 'PHOTO',
    "status" "PlannerPostStatus" NOT NULL DEFAULT 'DRAFT',
    "category" "PlannerCategory",
    "caption" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "planned_at" TIMESTAMPTZ(3),
    "published_at" TIMESTAMPTZ(3),
    "position" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cover_media_id" UUID,
    "crop_x" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "crop_y" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "crop_zoom" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "ig_media_id" TEXT,
    "ig_permalink" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "planner_posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planner_post_items" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "media_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "planner_post_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planner_secrets" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "meta" JSONB,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "planner_secrets_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "planner_posts_ig_media_id_key" ON "planner_posts"("ig_media_id");

-- CreateIndex
CREATE INDEX "planner_posts_status_position_idx" ON "planner_posts"("status", "position");

-- CreateIndex
CREATE INDEX "planner_post_items_post_id_position_idx" ON "planner_post_items"("post_id", "position");

-- CreateIndex
CREATE INDEX "planner_post_items_media_id_idx" ON "planner_post_items"("media_id");

-- AddForeignKey
ALTER TABLE "planner_post_items" ADD CONSTRAINT "planner_post_items_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "planner_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planner_post_items" ADD CONSTRAINT "planner_post_items_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "planner_media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

