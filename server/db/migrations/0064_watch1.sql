-- 0064 — was the journal watching? One row per account and broker day (WATCH-1; the owner's brief of 2026-11-10, from
-- SIG-C-SHADOW's finding, and the plan's rulings R1–R7, D-955).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. SIG-C-SHADOW found the detector identical to the Python reference on every day the journal watched (41/41), and
-- every one of its 30 mismatches on 11-04/05/06 — days the journal was not running. Nothing recorded that: a day with no
-- signal row and a day nobody watched read the same, so SIG-C's exit criterion (≥ 20 live signals over ≥ 2 weeks) could
-- not be trusted. From here SIG-A's pass writes down, each broker day, whether it was looking, and SIG-C counts only the
-- days it watched whole.
--
-- WHAT CHANGES, AND NOTHING ELSE. One new table. No table is rebuilt, no row is deleted, no value a journal holds is
-- changed. Applied to a journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- Machine-written — by SIG-A's pass and by every read that measures the broker's clock — and nothing else writes it.
-- It goes with its account (ON DELETE CASCADE), is not one of the counts the account's delete confirmation names
-- (D-351), and is in a backup: a reading of a moment cannot be read again.
--
--   account_id          the account SIG-A's pass watched — the one MetaTrader is logged in to
--   broker_day          the broker's calendar day (D-389); a journal tab's day is the broker day of that name (D-631)
--   first_read_time     the first and last broker minute in 09:30–15:13 at which the pass looked with MetaTrader
--   last_read_time      answering (broker-unix, as `signals.signal_time`). Both NULL on a row a clock reading alone made
--   clock_reads         reads that measured the broker's clock for this account that day — the guard's deals reads and
--                       his syncs; 0 is possible on a fully watched quiet day (the clock is not measured each minute)
--   detector_minutes    minutes of 10:32–15:13 whose detector read came back with the day's bars; a whole day is 282
--   last_detector_time  the newest minute counted — a minute counts only when newer, so a restart or the clock stepping
--                       back never counts one twice; NULL exactly when none is counted
--
-- Whether the 09:30 proposal exists is not a column: `context_proposals` holds it on the same key, and a copy could
-- disagree. No index beyond the primary key: both reads — one day, and an account's first watched day — walk it.

CREATE TABLE day_watch (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
  CONSTRAINT day_watch_account_is_an_id
  CHECK ( typeof(account_id) = 'text' AND length(account_id) = 36 ),

  broker_day TEXT NOT NULL
  CONSTRAINT day_watch_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(broker_day) IS broker_day ),

  first_read_time INTEGER
  CONSTRAINT day_watch_first_read_is_a_minute
  CHECK ( first_read_time IS NULL OR (typeof(first_read_time) = 'integer' AND first_read_time > 0 AND first_read_time % 60 = 0) ),

  last_read_time INTEGER
  CONSTRAINT day_watch_last_read_is_a_minute
  CHECK ( last_read_time IS NULL OR (typeof(last_read_time) = 'integer' AND last_read_time > 0 AND last_read_time % 60 = 0) ),

  clock_reads INTEGER NOT NULL DEFAULT 0
  CONSTRAINT day_watch_clock_reads_is_a_count
  CHECK ( typeof(clock_reads) = 'integer' AND clock_reads >= 0 ),

  detector_minutes INTEGER NOT NULL DEFAULT 0
  CONSTRAINT day_watch_detector_minutes_is_a_count
  CHECK ( typeof(detector_minutes) = 'integer' AND detector_minutes BETWEEN 0 AND 1440 ),

  last_detector_time INTEGER
  CONSTRAINT day_watch_last_detector_is_a_minute
  CHECK ( last_detector_time IS NULL OR (typeof(last_detector_time) = 'integer' AND last_detector_time > 0 AND last_detector_time % 60 = 0) ),

  CONSTRAINT day_watch_reads_go_together
  CHECK ( (first_read_time IS NULL) = (last_read_time IS NULL) ),

  CONSTRAINT day_watch_reads_in_order
  CHECK ( first_read_time IS NULL OR first_read_time <= last_read_time ),

  -- Every minute the row names is on the row's own broker day (broker-unix reads as UTC: D-389).
  CONSTRAINT day_watch_reads_on_its_day
  CHECK ( first_read_time IS NULL OR (date(first_read_time, 'unixepoch') = broker_day AND date(last_read_time, 'unixepoch') = broker_day) ),

  CONSTRAINT day_watch_detector_count_goes_with_its_minute
  CHECK ( (detector_minutes = 0) = (last_detector_time IS NULL) ),

  -- A detector read is a read: the minute it counted lies within the day's first and last look — and so on the row's
  -- day too, by `day_watch_reads_on_its_day` (which is why no CHECK of its own says so).
  CONSTRAINT day_watch_detector_within_the_reads
  -- (NOT NULL said out loud: a BETWEEN against a NULL read is NULL, which a CHECK would let pass.)
  CHECK ( last_detector_time IS NULL OR (first_read_time IS NOT NULL AND last_detector_time BETWEEN first_read_time AND last_read_time) ),

  PRIMARY KEY (account_id, broker_day)
);
