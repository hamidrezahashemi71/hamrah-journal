-- 0043 — a plan's entry type, a missed plan and what it would have done, his own reason for an exit, and the end of
-- his day as a decision (GREEN-3; owner's brief of 2026-10-21 and his answers of 2026-10-22, D-682…).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. JOURNAL_REVIEW_FENEFX_96938 §5 G4: how he enters (SP2L, first touch, breakout pullback…) lives only in free
-- text and cannot be counted. G5: missed setups are #note cards — the day's "2 missed setups" cannot be read back, nor
-- what they would have done. G6: 14 of 25 results say OTHER, so an exit by rule cannot be told from an exit in fear.
-- §1 rule 4: «پایان روز، تصمیم است نه اتفاق» — ending the day had nowhere to be written down.
--
-- WHAT CHANGES, AND NOTHING ELSE. Five columns added to `cards`, two to `account_guard_settings`, and one new table.
-- No table is rebuilt, no row is deleted, and no value a journal already holds is changed: every existing card reads
-- NULL in each new column, and MetaTrader's own `exit_reason` (0024, D-460) is not touched — his reason is a column
-- of its own (owner's ruling 2026-10-22, D-682). Applied to his journal only by `pnpm db:migrate` (D-294), which takes
-- the pre-migration image first (D-261b).
--
-- ## `cards` — five columns, `ALTER TABLE … ADD COLUMN`, the shape of 0036 (a CHECK naming `kind` is held by
-- `sqlite-add-column-check.integration.test.ts`)
--
--   entry_type    a #plan's entry mechanism (G4). The setup stays the context (BLSH / TREND); this is how he gets in.
--                 NULL is "not said". Shown on the #trade made from the plan through `from_plan_card_id`, never copied.
--   exit_why      a #result's exit reason as he gives it (G6). NULL is "not given": the broker's `exit_reason` stands.
--                 No ticket is needed — his reason is his, MetaTrader's stays MetaTrader's (D-682).
--   missed_at     when he marked a #plan «از دست رفت» (G5), in UTC (`…Z`). NULL is not missed. The plan's state stays
--                 derived (D-003): this is the fact it is derived from, as `plan_closures` is for a withdrawn plan.
--   hypo_outcome  what the missed plan would have done by the broker day's M1 bars (D-684): TARGET or STOP by first
--                 touch after the entry was touched, NEITHER when the day closed with neither, AMBIGUOUS when one bar
--                 holds both — never guessed. NULL is "not read": no bars, no levels, or the day not over yet.
--   hypo_at       the UTC instant (`…Z`) of the bar that decided it. Present exactly when `hypo_outcome` is.

ALTER TABLE cards ADD COLUMN entry_type TEXT DEFAULT NULL
  CONSTRAINT entry_type_only_on_a_plan
  CHECK ( entry_type IS NULL OR kind = 'PLAN' )
  CONSTRAINT entry_type_is_known
  CHECK ( entry_type IS NULL OR entry_type IN ('SP2L_E1', 'SP2L_E2', 'FIRST_TOUCH', 'SECOND_ENTRY', 'BREAKOUT_PULLBACK',
                                               'BREAK_TEST', 'FAILED_BREAKOUT', 'OTHER') );

ALTER TABLE cards ADD COLUMN exit_why TEXT DEFAULT NULL
  CONSTRAINT exit_why_only_on_a_result
  CHECK ( exit_why IS NULL OR kind = 'RESULT' )
  CONSTRAINT exit_why_is_known
  CHECK ( exit_why IS NULL OR exit_why IN ('TARGET', 'STOP', 'BE_STOP', 'PARTIAL', 'RULE_SIGNAL', 'TIME_STOP', 'NEWS',
                                           'FEAR', 'OTHER') );

ALTER TABLE cards ADD COLUMN missed_at TEXT DEFAULT NULL
  CONSTRAINT missed_only_on_a_plan
  CHECK ( missed_at IS NULL OR kind = 'PLAN' )
  CONSTRAINT missed_at_is_utc
  CHECK ( missed_at IS NULL OR (unixepoch(missed_at) IS NOT NULL AND missed_at GLOB '*Z') );

ALTER TABLE cards ADD COLUMN hypo_outcome TEXT DEFAULT NULL
  CONSTRAINT hypo_only_on_a_missed_plan
  CHECK ( hypo_outcome IS NULL OR missed_at IS NOT NULL )
  CONSTRAINT hypo_outcome_is_known
  CHECK ( hypo_outcome IS NULL OR hypo_outcome IN ('TARGET', 'STOP', 'NEITHER', 'AMBIGUOUS') );

ALTER TABLE cards ADD COLUMN hypo_at TEXT DEFAULT NULL
  CONSTRAINT hypo_at_goes_with_its_outcome
  CHECK ( (hypo_at IS NULL) = (hypo_outcome IS NULL) )
  CONSTRAINT hypo_at_is_utc
  CHECK ( hypo_at IS NULL OR (unixepoch(hypo_at) IS NOT NULL AND hypo_at GLOB '*Z') );

-- ## `account_guard_settings` — two of his day rules (D-686)
--
--   first_touch_warning  the sizing panel's ⚠ row on a FIRST_TOUCH plan, his words, one line of 1…120 characters
--   missed_urge_minutes  how long after a plan is marked missed the panel asks «حس جبران؟»; 0 is off, at most 240
--
-- Every write names the columns (`server/repository/guard-settings.ts`), so each DEFAULT is read by this migration's
-- existing rows and nothing after — the same values `DEFAULT_GUARD_SETTINGS` gives an account with no row.

ALTER TABLE account_guard_settings ADD COLUMN first_touch_warning TEXT NOT NULL
  DEFAULT 'تاچ اول — دو برندهٔ تاچ اول هر دو زیر 0.5R بودند'
  CONSTRAINT first_touch_warning_is_one_line
  CHECK ( typeof(first_touch_warning) = 'text' AND length(first_touch_warning) BETWEEN 1 AND 120
          AND first_touch_warning NOT GLOB ' *' AND first_touch_warning NOT GLOB '* '
          AND instr(first_touch_warning, char(0)) = 0 AND instr(first_touch_warning, char(9)) = 0
          AND instr(first_touch_warning, char(10)) = 0 AND instr(first_touch_warning, char(13)) = 0 );

ALTER TABLE account_guard_settings ADD COLUMN missed_urge_minutes INTEGER NOT NULL DEFAULT 60
  CONSTRAINT missed_urge_minutes_in_range
  CHECK ( typeof(missed_urge_minutes) = 'integer' AND missed_urge_minutes BETWEEN 0 AND 240 );

-- ## `day_ends` — «پایان روز», the day ended by his decision (§1 rule 4, D-683)
--
-- One per account and broker day. Its own table, not `day_reviews`: a review draft has no row (0031), and the day is
-- usually ended before it is reviewed (owner's ruling 2026-10-22). Keyed by the broker day, so the next day has none —
-- the rollover clears the sizing panel's «روز تمام شده» by itself, as it clears the mood gate (D-665). He may take it
-- back on the same day (the row is deleted; nothing else points at it).
--
--   broker_day  the broker day it ends — the journal's tab of the same date (D-541)
--   ended_at    when he pressed it, in UTC (`…Z`)
--   ended_by    why: TWO_TRADES · MOOD_GATE · TIME · MISSED_URGE · BUDGET · MANUAL
--   end_note    his one line, at most 120 characters, no space at either end; NULL when he wrote none
--
-- It goes with its account (ON DELETE CASCADE), and the account's delete confirmation counts it: he wrote it (rule 6).

CREATE TABLE day_ends (
  id TEXT PRIMARY KEY
  CONSTRAINT day_end_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  broker_day TEXT NOT NULL
  CONSTRAINT day_end_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  ended_at TEXT NOT NULL
  CONSTRAINT day_end_at_is_utc
  CHECK ( unixepoch(ended_at) IS NOT NULL AND ended_at GLOB '*Z' ),

  ended_by TEXT NOT NULL
  CONSTRAINT day_end_reason_is_known
  CHECK ( ended_by IN ('TWO_TRADES', 'MOOD_GATE', 'TIME', 'MISSED_URGE', 'BUDGET', 'MANUAL') ),

  end_note TEXT
  CONSTRAINT day_end_note_is_one_short_line
  CHECK ( end_note IS NULL OR ( typeof(end_note) = 'text' AND length(end_note) BETWEEN 1 AND 120
          AND end_note NOT GLOB ' *' AND end_note NOT GLOB '* '
          AND instr(end_note, char(0)) = 0 AND instr(end_note, char(9)) = 0
          AND instr(end_note, char(10)) = 0 AND instr(end_note, char(13)) = 0 ) ),

  CONSTRAINT one_day_end_per_day UNIQUE (account_id, broker_day)
);
