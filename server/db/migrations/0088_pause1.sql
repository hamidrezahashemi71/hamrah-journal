-- 0088 — PAUSE-1: «مکث» — a pause of the trading day is a day fact (owner 2026-11-25 15:39, ruled 15:42 "I agree with all"; D-1119).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. He can switch trading off for the hours he chooses — «تا خودم ادامه دهم», 15 / 30 / 60 minutes, or until a time he
-- types. While a pause is in force a new #plan is refused (the card-kind registry's `whilePaused`) and an unsent plan's send
-- is refused (S6). Orders already in MetaTrader and open positions are never touched: E-6 and the journal's cancel retries
-- read `day_ends` alone, never this table.
--
-- WHAT CHANGES, AND ONLY THIS: one new table, `day_pauses`; five triggers on it; one index. No existing table, column or row
-- is read, moved or rewritten; nothing references the new table. Applied to his journal only by `pnpm db:migrate` (D-294),
-- which takes the pre-migration image first.
--
-- A ROW is one pause. `ends_at` is its planned end, ALWAYS written: the time he chose, or — «تا خودم ادامه دهم» — the trading
-- day's end (a pause never outlives its day; the server computes every end). `ended_at` / `ended_by` are written only when a
-- press cuts it short: his play (OWNER) or his stop, «پایان روز» (DAY_END), in the stop's own transaction and instant. Not
-- written: it ended at `ends_at` by itself — by its time (TIMED) or by the day running out (UNTIL_RESUMED); how it ended is a
-- pure reading of the row (`shared/day-pause/rule.ts`), never a second writer, so a pause that runs out while the journal is
-- closed is recorded truly and no loop writes anything.
--
-- Every instant is a UTC `toISOString()` (`…Z`, 24 characters) or the same without its milliseconds (20) — never another
-- fraction, so SQLite and `Date.parse` read every instant alike — and is compared through unixepoch(…, 'subsec'), never as
-- text (executor_orders' LIVE_NOW precedent).
--
-- In force at T:  paused_at <= T < COALESCE(ended_at, ends_at)  — half-open, so a pause may begin at the instant another ended.

CREATE TABLE day_pauses (
  id TEXT PRIMARY KEY
  CONSTRAINT day_pause_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  -- The day it was pressed on, by the header's rule (`headerCallDay`): the account's broker day, or his local day for an
  -- account bound to no login.
  broker_day TEXT NOT NULL
  CONSTRAINT day_pause_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(broker_day) = broker_day ),

  paused_at TEXT NOT NULL
  CONSTRAINT day_pause_from_is_utc
  CHECK ( ( paused_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z' OR paused_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z' )
          AND unixepoch(paused_at, 'subsec') IS NOT NULL ),

  span TEXT NOT NULL
  CONSTRAINT day_pause_span_is_known
  CHECK ( span IN ('UNTIL_RESUMED', 'TIMED') ),

  ends_at TEXT NOT NULL
  CONSTRAINT day_pause_end_is_utc_and_after_its_start
  CHECK ( ( ends_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z' OR ends_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z' )
          AND unixepoch(ends_at, 'subsec') IS NOT NULL
          AND unixepoch(ends_at, 'subsec') > unixepoch(paused_at, 'subsec') ),

  -- Strictly before `ends_at`: a press after the planned end can never be written, so "ended by its time" needs no writer.
  ended_at TEXT
  CONSTRAINT day_pause_cut_short_within_its_span
  CHECK ( ended_at IS NULL OR ( ( ended_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z' OR ended_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z' )
          AND unixepoch(ended_at, 'subsec') IS NOT NULL
          AND unixepoch(ended_at, 'subsec') >= unixepoch(paused_at, 'subsec')
          AND unixepoch(ended_at, 'subsec') < unixepoch(ends_at, 'subsec') ) ),

  ended_by TEXT
  CONSTRAINT day_pause_ended_by_is_known
  CHECK ( ended_by IS NULL OR ended_by IN ('OWNER', 'DAY_END') ),

  CONSTRAINT day_pause_ended_both_or_neither
  CHECK ( (ended_at IS NULL) = (ended_by IS NULL) ),

  -- The backstop the DDL can hold without the account's clock: a pause lies on its own day, give or take any zone (UTC+14 to
  -- UTC-12), and spans 25 hours at most — a day of his own clock may have 25 (daylight saving's fall-back). The server bounds
  -- it by the trading day's end (`dayEdgeOf`).
  CONSTRAINT day_pause_within_its_day
  CHECK ( unixepoch(paused_at, 'subsec') >= unixepoch(broker_day, '-1 day')
          AND unixepoch(ends_at, 'subsec') <= unixepoch(broker_day, '+2 days')
          AND unixepoch(ends_at, 'subsec') - unixepoch(paused_at, 'subsec') <= 90000 )
);

-- Two pauses of one account never overlap: each one's span is from its start to its EFFECTIVE end (its press, or its planned
-- end), on both sides — so a restore that puts back a short pause before the cut-short one it followed is not refused
-- (half-open spans: a pause may begin at the very instant another ended). Only an INSERT needs it: the one UPDATE a row takes
-- (its end, earlier than its planned end) can only shorten a span.
CREATE TRIGGER day_pauses_never_overlap
BEFORE INSERT ON day_pauses
WHEN EXISTS (
  SELECT 1 FROM day_pauses AS other
  WHERE other.account_id = NEW.account_id
    AND unixepoch(other.paused_at, 'subsec') < unixepoch(COALESCE(NEW.ended_at, NEW.ends_at), 'subsec')
    AND unixepoch(COALESCE(other.ended_at, other.ends_at), 'subsec') > unixepoch(NEW.paused_at, 'subsec')
)
BEGIN
  SELECT RAISE(ABORT, 'day_pauses_never_overlap');
END;

-- A row is never replaced (`INSERT OR REPLACE` would delete the fact it meets and write another; 0086's precedent).
CREATE TRIGGER day_pauses_are_never_replaced
BEFORE INSERT ON day_pauses
WHEN EXISTS (SELECT 1 FROM day_pauses WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'day_pauses_are_never_replaced');
END;

-- A pause goes only with its account (the cascade): no lone DELETE takes a day fact away. The first trigger that names
-- `accounts`: a later rebuild of that table (D-085's recipe — create, copy, DROP, rename) must drop this trigger before its
-- DROP and create it again after the rename, or the rename fails (safely: the migration's transaction rolls back).
CREATE TRIGGER day_pauses_go_only_with_their_account
BEFORE DELETE ON day_pauses
WHEN EXISTS (SELECT 1 FROM accounts WHERE id = OLD.account_id)
BEGIN
  SELECT RAISE(ABORT, 'day_pauses_go_only_with_their_account');
END;

-- A pause is a fact: what it was is never rewritten.
CREATE TRIGGER day_pauses_are_facts
BEFORE UPDATE OF id, account_id, broker_day, paused_at, span, ends_at ON day_pauses
BEGIN
  SELECT RAISE(ABORT, 'day_pauses_are_facts');
END;

-- Its end is written once, by one press — never rewritten, never taken back.
CREATE TRIGGER day_pauses_end_once
BEFORE UPDATE OF ended_at, ended_by ON day_pauses
WHEN OLD.ended_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'day_pauses_end_once');
END;

-- For the account's rows: every comparison above goes through unixepoch(), so the index serves the account_id prefix, never a
-- range on paused_at — enough at a few rows a day.
CREATE INDEX idx_day_pauses_account ON day_pauses (account_id, paused_at);
