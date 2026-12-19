-- Every movement carries a permit (owner, 2026-12-19).
--
-- Until now only a dispatch permit had a number: a manual وارد, a مرتجع, a
-- تسوية, an عكسي and an opening balance wrote a movement with no permit at all,
-- and the screens showed "بدون إذن" beside them.
--
-- This migration adds the one column the new rule needs: where a permit came
-- from. It is additive and it touches no existing row: the owner chose to leave
-- the movements already in his database exactly as they are, so nothing is
-- backfilled and no number is assigned after the fact. A movement written from
-- now on creates its permit first, through the same allocator dispatch uses.
ALTER TABLE permits
  ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'dispatch';

-- The screen that lists a document's origin, and the reports that group by it.
CREATE INDEX IF NOT EXISTS idx_permits_origin ON permits (origin);
