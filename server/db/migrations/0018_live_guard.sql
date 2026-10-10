-- 0018 — the live risk guard's two tables (5L-A, HAMRAH_LIVE_ASSISTANT_SPEC §3 L-A; D-386 … D-390).
--
-- Two new tables and nothing else: no existing table is altered, rebuilt or read, so none of the cascade hazard in
-- ARCHITECTURE.md §3 and nothing a journal already holds can change. Applied to his journal only by `pnpm db:migrate`
-- (D-294).
--
-- ## 1. `account_guard_settings` — the guard's thresholds that are not already on the account
--
-- One row per account, written the first time he saves the guard's settings. **No row means his current rules**, which
-- are defined once, in `shared/schemas/guard-settings.ts`; nothing is seeded here, so a default can never be read from
-- two places. A NULL threshold switches its rule off.
--
--   no_stop_seconds      R3  an open position with no stop for this long                NULL = off
--   revenge_minutes      R5  a new position this soon after a losing close              NULL = off
--   max_trades_per_day   R6  more positions opened in a broker day than this            NULL = off
--   allowed_from_minute  R7  the hours he allows himself, as minutes of HIS day         both NULL = off
--   allowed_to_minute        (0 = 00:00 … 1439 = 23:59); from > to is a window across midnight
--   drawdown_max_bp      R8  drawdown from the account's closed-balance peak, in basis points   NULL = off
--
-- R1's limit and R4's are **not here**: they are `accounts.daily_loss_max_bp` and `accounts.risk_pct_max_bp`, which the
-- journal already judges his cards by. One rule, one number.
--
-- A table of its own rather than six more columns on `accounts`: these are read by one feature and written by one form,
-- and `ON DELETE CASCADE` takes them with the account.

CREATE TABLE account_guard_settings (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,

  no_stop_seconds INTEGER
  CONSTRAINT no_stop_seconds_in_range
  CHECK ( no_stop_seconds IS NULL OR (typeof(no_stop_seconds) = 'integer' AND no_stop_seconds BETWEEN 1 AND 3600) ),

  revenge_minutes INTEGER
  CONSTRAINT revenge_minutes_in_range
  CHECK ( revenge_minutes IS NULL OR (typeof(revenge_minutes) = 'integer' AND revenge_minutes BETWEEN 1 AND 1440) ),

  max_trades_per_day INTEGER
  CONSTRAINT max_trades_per_day_in_range
  CHECK ( max_trades_per_day IS NULL OR (typeof(max_trades_per_day) = 'integer' AND max_trades_per_day BETWEEN 1 AND 1000) ),

  allowed_from_minute INTEGER
  CONSTRAINT allowed_from_is_a_minute_of_the_day
  CHECK ( allowed_from_minute IS NULL OR (typeof(allowed_from_minute) = 'integer' AND allowed_from_minute BETWEEN 0 AND 1439) ),

  allowed_to_minute INTEGER
  CONSTRAINT allowed_to_is_a_minute_of_the_day
  CHECK ( allowed_to_minute IS NULL OR (typeof(allowed_to_minute) = 'integer' AND allowed_to_minute BETWEEN 0 AND 1439) )
  CONSTRAINT allowed_hours_are_both_or_neither
  CHECK ( (allowed_from_minute IS NULL) = (allowed_to_minute IS NULL) )
  CONSTRAINT allowed_hours_are_a_window
  CHECK ( allowed_from_minute IS NULL OR allowed_from_minute <> allowed_to_minute ),

  drawdown_max_bp INTEGER
  CONSTRAINT drawdown_max_bp_in_range
  CHECK ( drawdown_max_bp IS NULL OR (typeof(drawdown_max_bp) = 'integer' AND drawdown_max_bp BETWEEN 1 AND 10000) ),

  updated_at TEXT NOT NULL
  CONSTRAINT guard_settings_updated_at_is_an_instant
  CHECK ( unixepoch(updated_at) IS NOT NULL
      AND (updated_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR updated_at GLOB '*Z') )
);

-- ## 2. `alert_events` — every alert the guard fired, with what it measured
--
-- An alert is an **event with its evidence** — the instant, the rule, and the figures it was measured from — as a
-- plan's closure is (0015). It is never a verdict on a card (D-140 stands): no card column says a rule was broken, and
-- nothing here references a card.
--
-- **The UNIQUE key is the no-duplicate rule.** A rule fires once per account, broker day, subject and step; the guard
-- re-derives the same key after a terminal reconnect or a journal restart, and the second insert does nothing. The rows
-- of the day are also the whole of the guard's memory, so a restart needs nothing else.
--
--   rule        'R1' … — the rule's id; which ids exist is the code's list (`shared/live-guard/rules.ts`), so a rule
--               added later needs no rebuild of this table
--   level       1 banner · 2 + toast and phone · 3 + terminal alert, repeated (the channels are the next session's)
--   subject     what the alert is about: a position's ticket, a group of them, or '' for the account as a whole
--   step        which firing of the rule: R1's 50 / 75 / 100, R3's repeat number, otherwise 0
--   broker_day  the broker's calendar day the alert belongs to — the day R1 counts a loss over
--   broker_time the broker's wall clock when it fired, verbatim and with no offset, as `cards.mt5_broker_time`
--   day         his local day, the tab the banner is shown on
--   measured    the figures, as a JSON object. The table guarantees the object; that its values are integers (money
--               in minor units) and strings, never a float, is `MeasuredSchema`'s, held on every write and read —
--               a CHECK cannot walk a JSON value (`data-integrity-reviewer`)

CREATE TABLE alert_events (
  id         TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  rule TEXT NOT NULL
  CONSTRAINT alert_rule_is_a_rule_id
  CHECK ( rule GLOB 'R[1-9]*' AND length(rule) <= 4 AND substr(rule, 2) NOT GLOB '*[^0-9a-z]*' ),

  level INTEGER NOT NULL
  CONSTRAINT alert_level_is_known
  CHECK ( level IN (1, 2, 3) ),

  subject TEXT NOT NULL
  CONSTRAINT alert_subject_is_short
  CHECK ( length(subject) <= 200 ),

  step INTEGER NOT NULL
  CONSTRAINT alert_step_is_not_negative
  CHECK ( typeof(step) = 'integer' AND step >= 0 ),

  broker_day TEXT NOT NULL
  CONSTRAINT alert_broker_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  broker_time TEXT NOT NULL
  CONSTRAINT alert_broker_time_has_no_offset
  CHECK ( broker_time GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),

  day TEXT NOT NULL
  CONSTRAINT alert_day_is_a_day
  CHECK ( day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  occurred_at TEXT NOT NULL
  CONSTRAINT alert_occurred_at_is_an_instant
  CHECK ( unixepoch(occurred_at) IS NOT NULL
      AND (occurred_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR occurred_at GLOB '*Z') ),

  measured TEXT NOT NULL
  CONSTRAINT alert_measured_is_a_json_object
  CHECK ( json_valid(measured) AND json_type(measured) = 'object' ),

  CONSTRAINT alert_fires_once
  UNIQUE (account_id, broker_day, rule, subject, step)
);

CREATE INDEX idx_alert_events_day ON alert_events(account_id, day);
