-- 0033 — the day's context and the weights that size by it (CTX-1; owner's brief and rulings of 2026-10-14,
-- D-559…D-563).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. One deliberate call per account per broker day — «کانتکست روز»: صعودی / نزولی / رنج — and every size the
-- calculator and the sizing panel compute scaled by a weight read from it, so an entry against the day's direction is
-- smaller than the same entry with it. The weights are his (Settings); a setup version may carry its own least R:R.
--
-- WHAT CHANGES, AND NOTHING ELSE. One new table and five columns added to two existing tables. No table is rebuilt, no
-- row is deleted, and no value a journal already holds is changed. Applied to his journal only by `pnpm db:migrate`
-- (D-294), which takes the pre-migration image first (D-261b).
--
-- ## 1. `day_contexts` — every call he made, kept
--
-- Append-only. A change during the day (نزولی → رنج at 09:43) is a second row, never an update of the first: a fill is
-- judged against the context **in force at its fill time**, so the earlier call has to survive the later one. The
-- latest row of a day — by `set_at`, then `rowid` — is the day's context; a day with no row is «تعیین نشده».
--
--   day       the broker day it is the context of — the journal's tab, which is the broker day of the same date (D-541).
--             Only the current broker day can be given one (D-559): a call made after the fills is hindsight
--   context   UP «صعودی» · DOWN «نزولی» · RANGE «رنج»
--   set_at    when he made the call — the instant fills are compared with
--   note      his reason, one line of at most 120 characters; may be empty, never NULL
--
-- It goes with its account (ON DELETE CASCADE), and the account's delete confirmation counts it: he wrote it (rule 6).

CREATE TABLE day_contexts (
  id TEXT PRIMARY KEY
  CONSTRAINT day_context_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  day TEXT NOT NULL
  CONSTRAINT day_context_day_is_a_day
  CHECK ( day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  context TEXT NOT NULL
  CONSTRAINT day_context_is_known
  CHECK ( context IN ('UP', 'DOWN', 'RANGE') ),

  set_at TEXT NOT NULL
  CONSTRAINT day_context_set_at_is_an_instant
  CHECK ( unixepoch(set_at) IS NOT NULL AND (set_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR set_at GLOB '*Z') ),

  note TEXT NOT NULL
  CONSTRAINT day_context_note_is_one_short_line
  CHECK ( typeof(note) = 'text' AND length(note) <= 120 AND note NOT GLOB ' *' AND note NOT GLOB '* '
          AND instr(note, char(0)) = 0 AND instr(note, char(10)) = 0 AND instr(note, char(13)) = 0 )
);

CREATE INDEX idx_day_contexts_day ON day_contexts(account_id, day, set_at);

-- ## 2. `account_guard_settings` — the context weights and the news weight (D-560)
--
-- Basis points of the size, 10000 = 1.00. His v1 rule: with the context 1.00, in a range 0.75, against it 0.50, and
-- 0.50 within 30 minutes of a high-impact release on one of the instrument's currencies. A row that already exists
-- takes these, which is what an account with no row is sized by (`DEFAULT_GUARD_SETTINGS`); every write names the
-- columns (`server/repository/guard-settings.ts`), so each DEFAULT is read by this migration's existing rows and
-- nothing after. Never NULL: a weight is always some number, and 1.00 is how "no weighting" is said.

ALTER TABLE account_guard_settings ADD COLUMN ctx_with_bp INTEGER NOT NULL DEFAULT 10000
  CONSTRAINT ctx_with_bp_in_range
  CHECK ( typeof(ctx_with_bp) = 'integer' AND ctx_with_bp BETWEEN 0 AND 10000 );

ALTER TABLE account_guard_settings ADD COLUMN ctx_range_bp INTEGER NOT NULL DEFAULT 7500
  CONSTRAINT ctx_range_bp_in_range
  CHECK ( typeof(ctx_range_bp) = 'integer' AND ctx_range_bp BETWEEN 0 AND 10000 );

ALTER TABLE account_guard_settings ADD COLUMN ctx_against_bp INTEGER NOT NULL DEFAULT 5000
  CONSTRAINT ctx_against_bp_in_range
  CHECK ( typeof(ctx_against_bp) = 'integer' AND ctx_against_bp BETWEEN 0 AND 10000 );

ALTER TABLE account_guard_settings ADD COLUMN news_weight_bp INTEGER NOT NULL DEFAULT 5000
  CONSTRAINT news_weight_bp_in_range
  CHECK ( typeof(news_weight_bp) = 'integer' AND news_weight_bp BETWEEN 0 AND 10000 );

-- ## 3. `setups.rr_min_hundredths` — a setup version's own least R:R
--
-- Hundredths of R, as `accounts.rr_min_hundredths` (0005). NULL: the version names none, and the account's is shown.
-- Advisory beside the computed R:R, never a block. Every setup that exists keeps NULL.

ALTER TABLE setups ADD COLUMN rr_min_hundredths INTEGER
  CONSTRAINT setup_rr_min_is_positive
  CHECK ( rr_min_hundredths IS NULL OR (typeof(rr_min_hundredths) = 'integer' AND rr_min_hundredths > 0) );
