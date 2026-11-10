-- 0062 — «آیین پیش‌بازار»: the day's one routine fact, and his identity and challenge on the account (SMB7-C; the owner's
-- SMB7 items 6 and 8, approved 2026-11-02; S1–S9 and his plan-mode rulings R1–R4 of 2026-11-10).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. His pre-market routine (`playbook\MARKET_PREP.md`) is a guided flow in the journal now — the day's news seen, the
-- structure and its strength, the plans and one mandatory No-Trade line, the morning card offered, five minutes of
-- silence — and it is **recorded, never a gate**: STATS will set the days he did it beside the days he did not (S8).
-- S2: PREP-1's «پرپ انجام شد» and the routine's completion are ONE fact, not two. PREP-1 kept his «تأیید پرپ» on the
-- prep run (`prep_runs.confirmed_at`, 0061) and derived the day fact from it, the day's context call and its plans
-- (D-942). From here the press lives in this row alone, and the column on the run goes.
--
-- WHAT CHANGES. One new table; one column dropped from `prep_runs` after its values are moved here; two columns on
-- `account_guard_settings`. No other table is rebuilt or changed, `cards` gains no column. Applied to his journal only
-- by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- ## 1. `day_routines` — one row per account and broker day (the primary key IS the one-row rule)
--
--   account_id          whose day (C1); goes with the account (CASCADE)
--   broker_day          the day his header's calls are filed under — the broker's day by its measured clock, his own
--                       local day for an account bound to no login (`headerCallDay`, the rule CTX-1 and the mood share)
--   prep_confirmed_at   his «تأیید پرپ» — on the prep card or inside the flow; written once, NULL until then
--   strength            STRONG «قوی» · WEAK «ضعیف» — his read of a trend day (ruling R1); NULL on a range day or when not
--                       asked. Written with the finish
--   no_trade_card_id    the #note the flow wrote his No-Trade line into — the link that makes it once. SET NULL when he
--                       destroys the note from the bin (a soft delete keeps the link)
--   finished_at         the flow's last step. **The routine is done exactly when this is set** — there is no second column
--                       to disagree with it
--   skipped_steps       a JSON array of the steps passed by — MORNING (the morning card), SILENCE (the five minutes) —
--                       written with the finish and only with it. Which names it holds, once each and in the flow's
--                       order, is `shared/schemas/day-routine.ts`'s to refuse
--
-- A row is created by his first press of the day that writes one — «تأیید پرپ», the No-Trade line, or the finish — and
-- each column is written once (`server/repository/day-routines.ts`). Nothing deletes a row but the account's cascade.
-- Counted in the account's delete confirmation (rule 6): each row is a day he did something of his own.
--
-- ## 2. PREP-1's press, moved — then the column dropped
--
-- One row per (account, broker day) that has a confirmed run, holding the **earliest** press of the day's runs (a day
-- with the indicator on two symbols' charts had one press per run; the day's fact is when he first confirmed). Then
-- `prep_runs.confirmed_at` is dropped: its only constraint is its own CHECK, nothing indexes it, and the analytics
-- views are TEMP — so SQLite drops it in place, every other column and every row of `prep_runs` untouched.
--
-- ## 3. `account_guard_settings` — two columns of the account's own (ruling R3: per account)
--
--   identity_text          «هویت معاملاتی» — one sentence he writes once; NULL until he does. One line, 1–200 characters
--   setup_challenge_from   the 30-day one-setup challenge: the day he switched it on; NULL is off (the default)
--
-- Every write names the columns (`server/repository/guard-settings.ts`), so each DEFAULT is read by this migration's
-- existing rows and nothing after — the same values `DEFAULT_GUARD_SETTINGS` gives an account with no row.

CREATE TABLE day_routines (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
  CONSTRAINT day_routine_account_is_an_id
  CHECK ( typeof(account_id) = 'text' AND length(account_id) = 36 ),

  broker_day TEXT NOT NULL
  CONSTRAINT day_routine_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  prep_confirmed_at TEXT
  CONSTRAINT day_routine_prep_confirmed_at_is_an_instant
  CHECK ( prep_confirmed_at IS NULL OR (unixepoch(prep_confirmed_at) IS NOT NULL AND (prep_confirmed_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR prep_confirmed_at GLOB '*Z')) ),

  strength TEXT
  CONSTRAINT day_routine_strength_is_known
  CHECK ( strength IS NULL OR strength IN ('STRONG', 'WEAK') ),

  no_trade_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL
  CONSTRAINT day_routine_note_is_an_id
  CHECK ( no_trade_card_id IS NULL OR (typeof(no_trade_card_id) = 'text' AND length(no_trade_card_id) = 36) ),

  finished_at TEXT
  CONSTRAINT day_routine_finished_at_is_an_instant
  CHECK ( finished_at IS NULL OR (unixepoch(finished_at) IS NOT NULL AND (finished_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR finished_at GLOB '*Z')) ),

  skipped_steps TEXT
  CONSTRAINT day_routine_skipped_steps_is_an_array
  CHECK ( skipped_steps IS NULL OR (json_valid(skipped_steps) AND json_type(skipped_steps) = 'array') ),

  CONSTRAINT day_routine_skips_with_the_finish
  CHECK ( (finished_at IS NULL) = (skipped_steps IS NULL) ),

  CONSTRAINT day_routine_strength_with_the_finish
  CHECK ( strength IS NULL OR finished_at IS NOT NULL ),

  CONSTRAINT day_routine_one_per_day
  PRIMARY KEY (account_id, broker_day)
);

INSERT INTO day_routines (account_id, broker_day, prep_confirmed_at)
SELECT day.account_id, day.broker_day,
       (SELECT run.confirmed_at FROM prep_runs run
         WHERE run.account_id = day.account_id AND run.broker_day = day.broker_day AND run.confirmed_at IS NOT NULL
         ORDER BY unixepoch(run.confirmed_at, 'subsec'), run.confirmed_at LIMIT 1)
  FROM (SELECT DISTINCT account_id, broker_day FROM prep_runs WHERE confirmed_at IS NOT NULL) day;

ALTER TABLE prep_runs DROP COLUMN confirmed_at;

ALTER TABLE account_guard_settings ADD COLUMN identity_text TEXT DEFAULT NULL
  CONSTRAINT identity_text_is_one_line
  CHECK ( identity_text IS NULL OR (typeof(identity_text) = 'text' AND length(identity_text) BETWEEN 1 AND 200
          AND identity_text NOT GLOB ' *' AND identity_text NOT GLOB '* '
          AND instr(identity_text, char(0)) = 0 AND instr(identity_text, char(9)) = 0
          AND instr(identity_text, char(10)) = 0 AND instr(identity_text, char(13)) = 0) );

ALTER TABLE account_guard_settings ADD COLUMN setup_challenge_from TEXT DEFAULT NULL
  CONSTRAINT setup_challenge_from_is_a_day
  CHECK ( setup_challenge_from IS NULL OR setup_challenge_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' );
