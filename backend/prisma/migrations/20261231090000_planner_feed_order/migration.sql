-- Published posts get their own order in the feed: newest first by default, and can be moved by hand.
UPDATE "planner_posts"
SET "position" = -EXTRACT(EPOCH FROM COALESCE("published_at", "created_at"))
WHERE "status" = 'PUBLISHED';
