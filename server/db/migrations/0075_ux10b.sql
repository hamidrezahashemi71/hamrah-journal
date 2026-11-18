-- 0075 — where each of his day-context calls came from, and the moment a re-check measured (UX-10B, item 8 of his brief of
-- 2026-11-17; his rulings of 2026-11-18; D-1019).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. «بررسی دوبارهٔ ساختار» measures the session so far on his press, and stores nothing. When he adopts what it
-- measured, the adoption is a call of his like any other — but the 09:30 proposal and his 09:30 call stay the day's
-- reference: the prep trend, a prep level's grade and size, the signals and «آمار»'s suggested weights never read an
-- adopted re-check. To tell them apart, each call now says where it came from.
--
-- WHAT CHANGES, AND ONLY THIS: two added columns, NULL on every existing row. No rebuild, no row changed, nothing
-- back-filled: who made a call before 0075 was never recorded, and NULL says exactly that. A reader that leaves re-checks
-- out must keep those rows: `source IS NOT 'RECHECK'`, never `source <> 'RECHECK'`, which would drop every one of them.
--
--   source       OWNER: his press of a choice, or the routine's «تأیید». PROPOSAL: his «پذیرفتن» of the 09:30 proposal.
--                RECHECK: his «پذیرفتن» of a re-check. NULL: a call made before 0075 — and only those: every new write
--                names one (`addDayContext`), which a CHECK cannot say while the old rows stand
--   measured_at  the instant the server measured the bars an adopted re-check was read from — only on a RECHECK, and on
--                every RECHECK. Never after `set_at`, the instant of the adoption
--
-- The pair's CHECK is on the second column, so the first exists when it runs, and compares with `IS`: `source = 'RECHECK'`
-- is NULL on a NULL source, and SQLite passes a CHECK that is NULL — a measured moment on a row with no source would stand.
--
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image of the database
-- first (D-261b, D-294).

ALTER TABLE day_contexts ADD COLUMN source TEXT DEFAULT NULL
  CONSTRAINT day_context_source_is_known
  CHECK ( source IS NULL OR source IN ('OWNER', 'PROPOSAL', 'RECHECK') );

ALTER TABLE day_contexts ADD COLUMN measured_at TEXT DEFAULT NULL
  CONSTRAINT day_context_measured_at_is_an_instant
  CHECK ( measured_at IS NULL OR (typeof(measured_at) = 'text' AND unixepoch(measured_at) IS NOT NULL
          AND (measured_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR measured_at GLOB '*Z')) )
  CONSTRAINT day_context_measured_only_on_a_recheck
  CHECK ( (source IS 'RECHECK') = (measured_at IS NOT NULL) )
  CONSTRAINT day_context_measured_before_set
  CHECK ( measured_at IS NULL OR unixepoch(measured_at, 'subsec') <= unixepoch(set_at, 'subsec') );
