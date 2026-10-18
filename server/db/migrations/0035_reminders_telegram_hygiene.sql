-- 0035 — Telegram hygiene and reminders on #note cards (FIELD-1C; owner's brief of 2026-10-18, D-583…D-590).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. The same alert reached his Telegram again and again (R13a three times inside a minute, by his screenshot), and
-- he could not hush a rule he had already seen. And a #note could not remind him of anything later.
--
-- WHAT CHANGES, AND NOTHING ELSE. Four new tables and their indexes. No table is rebuilt, no row is deleted, and no
-- value a journal already holds is changed. Applied to his journal only by `pnpm db:migrate` (D-294), which takes the
-- pre-migration image first (D-261b).
--
-- ## `telegram_prefs` — one row, the journal's (plan dialog Q1, D-584)
--
-- Which rules never go to Telegram, and how long the same alert waits before it may go again. The bot token is NOT here
-- (it stays in `data/secrets/`, D-553): this row is safe to back up, and backups carry it. No row reads as the defaults:
-- nothing muted, 30 minutes.
--
--   muted_rules     a JSON array of rule ids (R1 … R26) — checked against the rule list by the schema on every read
--   repeat_minutes  the dedupe window, 0 … 1440; 0 is "send every one"

CREATE TABLE telegram_prefs (
  id INTEGER PRIMARY KEY
  CONSTRAINT telegram_prefs_is_one_row
  CHECK ( id = 1 ),

  muted_rules TEXT NOT NULL
  CONSTRAINT telegram_prefs_muted_is_an_array
  CHECK ( json_valid(muted_rules) AND json_type(muted_rules) = 'array' ),

  repeat_minutes INTEGER NOT NULL
  CONSTRAINT telegram_prefs_repeat_is_a_window
  CHECK ( typeof(repeat_minutes) = 'integer' AND repeat_minutes BETWEEN 0 AND 1440 ),

  updated_at TEXT NOT NULL
  CONSTRAINT telegram_prefs_updated_at_is_an_instant
  CHECK ( unixepoch(updated_at) IS NOT NULL AND (updated_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR updated_at GLOB '*Z') )
);

-- ## `telegram_mutes_today` — «ساکت کردن امروز» (D-585)
--
-- One rule, for one subject (a position, a group, a price alert, or '' for the account), for ONE broker day. The key is
-- the alert's own; a mute counts only for an alert of the same broker day, so it ends at broker midnight (D-389) with
-- no clock read. A write deletes that account's older days. Goes with its account (ON DELETE CASCADE).

CREATE TABLE telegram_mutes_today (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  broker_day TEXT NOT NULL
  CONSTRAINT mute_broker_day_is_a_date
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(broker_day) = broker_day ),

  rule TEXT NOT NULL
  CONSTRAINT mute_rule_is_a_rule
  CHECK ( rule GLOB 'R[1-9]*' AND length(rule) <= 4 ),

  subject TEXT NOT NULL
  CONSTRAINT mute_subject_is_short
  CHECK ( typeof(subject) = 'text' AND length(subject) <= 200 ),

  muted_at TEXT NOT NULL
  CONSTRAINT mute_muted_at_is_an_instant
  CHECK ( unixepoch(muted_at) IS NOT NULL AND (muted_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR muted_at GLOB '*Z') ),

  PRIMARY KEY (account_id, broker_day, rule, subject)
);

-- ## `telegram_skips` — an alert that was NOT sent to Telegram, and why (D-586)
--
-- Never silent: the day view's collapsed line counts these («N پیام به تلگرام فرستاده نشد»), and the back-fill of
-- `telegram_sends` never opens a send for an alert that has one. An alert has a send OR a skip, never both — the code
-- decides once, inside the tick.
--
--   reason   muted (his Settings) · muted-today (the line's button) · repeat (the same figure inside the window)

CREATE TABLE telegram_skips (
  alert_id TEXT NOT NULL PRIMARY KEY REFERENCES alert_events(id) ON DELETE CASCADE,

  reason TEXT NOT NULL
  CONSTRAINT telegram_skip_reason_is_known
  CHECK ( reason IN ('muted', 'muted-today', 'repeat') ),

  skipped_at TEXT NOT NULL
  CONSTRAINT telegram_skip_at_is_an_instant
  CHECK ( unixepoch(skipped_at) IS NOT NULL AND (skipped_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR skipped_at GLOB '*Z') )
);

-- ## `reminders` — «یادآور» on a #note (D-587)
--
-- A reminder belongs to its card and goes with it (ON DELETE CASCADE): a permanent delete or an account's delete takes
-- it. A card in the bin keeps its reminder, which does not ring until the card is restored (the due read joins the
-- visible cards). At most one reminder of a card is open — done ones are kept, hidden.
--
--   due_at            the next time it rings — an instant, compared by unixepoch (the brief's "UTC")
--   repeat            none · daily · weekdays (Mon–Fri on his clock, plan dialog Q3)
--   channel_*         browser notification, Telegram — at least one
--   status            pending → fired → done; fired → snoozed → fired; a repeating one goes back to pending
--   snoozed_until     set exactly while snoozed
--   fired_at, late    the last ring, and whether it rang late («دیرکرد»: the service was down, or the card was in the bin)
--   telegram_*        the last ring's Telegram send: counted before it goes out, one retry, then failed («ارسال نشد»)

CREATE TABLE reminders (
  id TEXT PRIMARY KEY
  CONSTRAINT reminder_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,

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

CREATE UNIQUE INDEX uq_reminder_open_per_card ON reminders(card_id) WHERE status <> 'done';

CREATE INDEX idx_reminders_due ON reminders(status, due_at);
