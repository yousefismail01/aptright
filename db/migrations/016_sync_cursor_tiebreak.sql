-- 016_sync_cursor_tiebreak.sql
--
-- Stops the incremental sync silently skipping rows.
--
-- THE BUG: the cursor was `:updated_at > watermark`, and the watermark was set
-- to the last row of each page. That is only safe if timestamps are close to
-- unique. They are nowhere near it -- the city rewrites this dataset in bulk,
-- so single timestamps cover enormous blocks of rows:
--
--     2024-11-15T17:42:20.906Z   6,012,808 rows
--     2020-11-09T17:53:48.034Z     327,647 rows
--     2026-08-20T14:54:53.996Z     100,835 rows
--
-- When a 5,000-row page ended inside one of those blocks, the next request
-- asked for rows strictly AFTER that timestamp and every remaining row sharing
-- it was skipped -- permanently, because the watermark had already moved past.
-- Production was sitting on exactly this: watermark at the 100,835-row
-- timestamp, 5,000 ingested, ~95,000 never applied, and the sync reporting
-- rows_synced: 0 as though it were caught up. Silent, and it looked healthy.
--
-- THE FIX: page on (:updated_at, :id) instead. Socrata's :id is unique and
-- orderable, so the pair is a total order and no page boundary can fall inside
-- an indivisible group.
ALTER TABLE aptscore.sync_state
  ADD COLUMN IF NOT EXISTS watermark_id text;

-- Rewind past the block that was partially consumed, so the skipped rows are
-- picked up on the next run. Upserts are idempotent, so re-reading rows we
-- already hold costs time and nothing else.
UPDATE aptscore.sync_state
   SET watermark = watermark - INTERVAL '1 millisecond',
       watermark_id = NULL,
       incomplete = true
 WHERE dataset = 'hpd_violations';
