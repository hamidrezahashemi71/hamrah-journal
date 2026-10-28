-- 0047 — «فهرست انتظار», the waiting list, and a reminder at the end of a task (WAIT-1; owner's idea of 2026-10-22,
-- his brief and plan-mode ruling of 2026-10-28, D-785…).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. Idle minutes between setups are where his impulse entries start (10-21: IMPATIENT 12:20 → a trade at 15:11). A
-- pre-written list of 5–30-minute tasks away from the market, picked from the top, is his counter-measure. A task he
-- starts may ring when its minutes are up — through FIELD-1C's reminders, the same pass, browser and Telegram (his
-- ruling: the reminders table is extended, not a second reminder kept beside it).
--
-- WHAT CHANGES, AND NOTHING ELSE. One new table, `wait_tasks`, seeded once with his eight tasks; and `reminders`
-- rebuilt so a reminder belongs to a #note OR to a wait task — exactly one. Every reminder a journal holds is copied
-- unchanged, naming every column on both sides; no other table is touched. Applied to his journal only by
-- `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- ## `wait_tasks`
--
--   account_id   NULL: the journal's list, shown on every account (the seeds). An account's own goes with it (CASCADE)
--   title        1–80 characters, his words
--   note         free text, '' when none
--   kind         PROJECT · STUDY · BODY · LIFE · NONE
--   minutes      5 … 30
--   status       TODO → DOING → DONE; TODO or DOING → SKIPPED; SKIPPED → DOING (started again from the bottom)
--   order_index  the list's order, lowest first; a skip puts it last
--   started_at   set exactly while DOING or DONE: the countdown reads it, so a reload never restarts the minutes
--   done_at      set exactly while DONE, with his offset (never 'Z'): what the day review counts, by his local day
--
-- At most one task is DOING (`uq_wait_task_doing`).
--
-- The seeds are written HERE, once — the runner applies a file once, so deleting every task never brings them back
-- (D-786). A fresh journal (a test's, `db:reset`) therefore always starts with these eight.

CREATE TABLE wait_tasks (
  id TEXT PRIMARY KEY
  CONSTRAINT wait_task_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,

  title TEXT NOT NULL
  CONSTRAINT wait_task_title_is_short
  CHECK ( typeof(title) = 'text' AND length(trim(title)) >= 1 AND length(title) <= 80 ),

  note TEXT NOT NULL
  CONSTRAINT wait_task_note_is_text
  CHECK ( typeof(note) = 'text' AND length(note) <= 2000 ),

  kind TEXT NOT NULL
  CONSTRAINT wait_task_kind_is_known
  CHECK ( kind IN ('PROJECT', 'STUDY', 'BODY', 'LIFE', 'NONE') ),

  minutes INTEGER NOT NULL
  CONSTRAINT wait_task_minutes_in_range
  CHECK ( typeof(minutes) = 'integer' AND minutes BETWEEN 5 AND 30 ),

  status TEXT NOT NULL
  CONSTRAINT wait_task_status_is_known
  CHECK ( status IN ('TODO', 'DOING', 'DONE', 'SKIPPED') ),

  order_index INTEGER NOT NULL
  CONSTRAINT wait_task_order_is_an_integer
  CHECK ( typeof(order_index) = 'integer' ),

  created_at TEXT NOT NULL
  CONSTRAINT wait_task_created_at_is_an_instant
  CHECK ( unixepoch(created_at) IS NOT NULL AND (created_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR created_at GLOB '*Z') ),

  started_at TEXT
  CONSTRAINT wait_task_started_at_is_an_instant
  CHECK ( started_at IS NULL OR (unixepoch(started_at) IS NOT NULL AND (started_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR started_at GLOB '*Z')) ),

  -- His offset, never 'Z': the day review counts a task by the first ten characters, his day (`countWaitTasksDone`).
  done_at TEXT
  CONSTRAINT wait_task_done_at_is_his_instant
  CHECK ( done_at IS NULL OR (unixepoch(done_at) IS NOT NULL AND done_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]') ),

  CONSTRAINT wait_task_started_has_its_time
  CHECK ( (status IN ('DOING', 'DONE')) = (started_at IS NOT NULL) ),

  CONSTRAINT wait_task_done_has_its_time
  CHECK ( (status = 'DONE') = (done_at IS NOT NULL) )
);

CREATE UNIQUE INDEX uq_wait_task_doing ON wait_tasks(status) WHERE status = 'DOING';

CREATE INDEX idx_wait_tasks_order ON wait_tasks(status, order_index);

-- His eight (the owner's message of 2026-10-28; the 2026-10-22 12:42 list is not in RESET_ROADMAP §2).
INSERT INTO wait_tasks (id, account_id, title, note, kind, minutes, status, order_index, created_at, started_at, done_at) VALUES
  ('0e4f1a20-0047-4000-8000-000000000001', NULL, 'مرور یک درس از کتابخانه',            '', 'STUDY',   10, 'TODO', 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL, NULL),
  ('0e4f1a20-0047-4000-8000-000000000002', NULL, 'پنج دقیقه تنفس / کشش',               '', 'BODY',     5, 'TODO', 2, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL, NULL),
  ('0e4f1a20-0047-4000-8000-000000000003', NULL, 'یک بخش از SP2L v2 را بازنویسی کن',   '', 'PROJECT', 20, 'TODO', 3, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL, NULL),
  ('0e4f1a20-0047-4000-8000-000000000004', NULL, 'یک ویدیوی Hougaard/Steenbarger',     '', 'STUDY',   20, 'TODO', 4, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL, NULL),
  ('0e4f1a20-0047-4000-8000-000000000005', NULL, 'کارت‌های دیروز را دوباره بخوان، نه چارت', '', 'STUDY',   10, 'TODO', 5, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL, NULL),
  ('0e4f1a20-0047-4000-8000-000000000006', NULL, 'آب، غذا، پنجره',                     '', 'LIFE',     5, 'TODO', 6, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL, NULL),
  ('0e4f1a20-0047-4000-8000-000000000007', NULL, 'یک آیتم صف را بازخوانی کن',          '', 'PROJECT', 15, 'TODO', 7, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL, NULL),
  ('0e4f1a20-0047-4000-8000-000000000008', NULL, 'پیاده‌روی کوتاه',                     '', 'BODY',    15, 'TODO', 8, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), NULL, NULL);

-- ## `reminders`, rebuilt: its owner is a #note or a wait task (D-787)
--
-- 0035's definition, column for column and CHECK for CHECK, with two changes: `card_id` may be NULL, and
-- `wait_task_id` (a wait task's reminder goes with it, ON DELETE CASCADE) follows it; `reminder_has_one_owner` holds
-- that exactly one is set. Built in D-085's order, as 0045 rebuilt `accounts`: `reminders_new` with the whole
-- definition, every row copied naming every column, the old dropped, the new renamed, both indexes created again and
-- one added. No table references `reminders`, so the rename rewrites nothing. The runner holds foreign keys OFF around
-- this file and runs `foreign_key_check` inside its transaction (D-084).

CREATE TABLE reminders_new (
  id TEXT PRIMARY KEY
  CONSTRAINT reminder_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  card_id TEXT REFERENCES cards(id) ON DELETE CASCADE,

  wait_task_id TEXT REFERENCES wait_tasks(id) ON DELETE CASCADE,

  due_at TEXT NOT NULL
  CONSTRAINT reminder_due_at_is_an_instant
  CHECK ( unixepoch(due_at) IS NOT NULL AND (due_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR due_at GLOB '*Z') ),

  repeat TEXT NOT NULL
  CONSTRAINT reminder_repeat_is_known
  CHECK ( repeat IN ('none', 'daily', 'weekdays') ),

  channel_browser INTEGER NOT NULL
  CONSTRAINT reminder_browser_is_a_flag
  CHECK ( channel_browser IN (0, 1) ),

  channel_telegram INTEGER NOT NULL
  CONSTRAINT reminder_telegram_is_a_flag
  CHECK ( channel_telegram IN (0, 1) ),

  status TEXT NOT NULL
  CONSTRAINT reminder_status_is_known
  CHECK ( status IN ('pending', 'fired', 'done', 'snoozed') ),

  snoozed_until TEXT
  CONSTRAINT reminder_snoozed_until_is_an_instant
  CHECK ( snoozed_until IS NULL OR (unixepoch(snoozed_until) IS NOT NULL AND (snoozed_until GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR snoozed_until GLOB '*Z')) ),

  fired_at TEXT
  CONSTRAINT reminder_fired_at_is_an_instant
  CHECK ( fired_at IS NULL OR (unixepoch(fired_at) IS NOT NULL AND (fired_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR fired_at GLOB '*Z')) ),

  late INTEGER NOT NULL
  CONSTRAINT reminder_late_is_a_flag
  CHECK ( late IN (0, 1) ),

  telegram_state TEXT
  CONSTRAINT reminder_telegram_state_is_known
  CHECK ( telegram_state IS NULL OR telegram_state IN ('pending', 'sent', 'failed') ),

  telegram_attempts INTEGER NOT NULL
  CONSTRAINT reminder_telegram_attempts_are_at_most_two
  CHECK ( typeof(telegram_attempts) = 'integer' AND telegram_attempts BETWEEN 0 AND 2 ),

  telegram_next_at TEXT
  CONSTRAINT reminder_telegram_next_at_is_an_instant
  CHECK ( telegram_next_at IS NULL OR (unixepoch(telegram_next_at) IS NOT NULL AND (telegram_next_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR telegram_next_at GLOB '*Z')) ),

  created_at TEXT NOT NULL
  CONSTRAINT reminder_created_at_is_an_instant
  CHECK ( unixepoch(created_at) IS NOT NULL AND (created_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR created_at GLOB '*Z') ),

  updated_at TEXT NOT NULL
  CONSTRAINT reminder_updated_at_is_an_instant
  CHECK ( unixepoch(updated_at) IS NOT NULL AND (updated_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR updated_at GLOB '*Z') ),

  CONSTRAINT reminder_has_one_owner
  CHECK ( (card_id IS NULL) <> (wait_task_id IS NULL) ),

  CONSTRAINT reminder_has_a_channel
  CHECK ( channel_browser = 1 OR channel_telegram = 1 ),

  CONSTRAINT reminder_snooze_has_its_time
  CHECK ( (status = 'snoozed') = (snoozed_until IS NOT NULL) ),

  CONSTRAINT reminder_fired_has_its_time
  CHECK ( status <> 'fired' OR fired_at IS NOT NULL ),

  CONSTRAINT reminder_telegram_only_on_its_channel
  CHECK ( channel_telegram = 1 OR telegram_state IS NULL ),

  -- `IS`, not `=`: with a NULL state an `=` branch is NULL, and a CHECK that comes out NULL passes.
  CONSTRAINT reminder_telegram_state_has_its_facts
  CHECK ( (telegram_state IS NULL      AND telegram_attempts = 0 AND telegram_next_at IS NULL)
       OR (telegram_state IS 'pending' AND telegram_next_at IS NOT NULL)
       OR (telegram_state IS 'sent'    AND telegram_attempts >= 1 AND telegram_next_at IS NULL)
       OR (telegram_state IS 'failed'  AND telegram_next_at IS NULL) )
);

INSERT INTO reminders_new (
  id, card_id, wait_task_id, due_at, repeat, channel_browser, channel_telegram, status, snoozed_until, fired_at, late,
  telegram_state, telegram_attempts, telegram_next_at, created_at, updated_at
)
SELECT
  id, card_id, NULL, due_at, repeat, channel_browser, channel_telegram, status, snoozed_until, fired_at, late,
  telegram_state, telegram_attempts, telegram_next_at, created_at, updated_at
FROM reminders;

DROP TABLE reminders;

ALTER TABLE reminders_new RENAME TO reminders;

CREATE UNIQUE INDEX uq_reminder_open_per_card ON reminders(card_id) WHERE status <> 'done';

CREATE UNIQUE INDEX uq_reminder_open_per_wait_task ON reminders(wait_task_id) WHERE status <> 'done';

CREATE INDEX idx_reminders_due ON reminders(status, due_at);
