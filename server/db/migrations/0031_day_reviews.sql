-- 0031 — the daily review (DAY-REVIEW-1; owner's brief and rulings of 2026-10-13, D-541).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. Every trading day is to end with one stored review per account: the day's facts as they were computed, frozen,
-- beside three short answers of his own. The weekly review and the AI layer are to read these frozen facts instead of
-- recomputing a past that keeps moving under later edits.
--
-- WHAT CHANGES, AND NOTHING ELSE. Two new tables. No table is rebuilt, no row is deleted, and no value a journal
-- already holds is changed — `cards` is not touched, and a review is not a card (his ruling: own tables, no rebuild).
-- Applied to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- ## 1. `day_reviews` — one per account per day, and only once he has saved it
--
-- A review that is still a draft has NO row: the computed part is a preview and his answers are in the browser until
-- he saves. So "never written silently" and "a draft is counted by nothing" hold by construction.
--
--   day               the journal day reviewed — the tab, which is the broker day of the same date (D-541)
--   best              «بهترین کار امروز»        — each of the three is one line of at most 120 characters, and may be
--   mistake           «بزرگ‌ترین اشتباه»          empty: an answer he did not give is an empty text, never a NULL the
--   tomorrow          «یک کار برای فردا»         app has to guess the meaning of
--   discipline        his own 1–5 rating of the day's discipline; NULL when he gave none
--   tomorrow_seen_at  when he closed «یک کار برای فردا» on a later day — it is shown once, and this is the once
--
-- It goes with its account (ON DELETE CASCADE), and the confirmation counts it: it is something he wrote (rule 6).

CREATE TABLE day_reviews (
  id TEXT PRIMARY KEY
  CONSTRAINT day_review_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  day TEXT NOT NULL
  CONSTRAINT day_review_day_is_a_day
  CHECK ( day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  best TEXT NOT NULL
  CONSTRAINT day_review_best_is_one_short_line
  CHECK ( typeof(best) = 'text' AND length(best) <= 120 AND best NOT GLOB ' *' AND best NOT GLOB '* '
          AND instr(best, char(0)) = 0 AND instr(best, char(10)) = 0 AND instr(best, char(13)) = 0 ),

  mistake TEXT NOT NULL
  CONSTRAINT day_review_mistake_is_one_short_line
  CHECK ( typeof(mistake) = 'text' AND length(mistake) <= 120 AND mistake NOT GLOB ' *' AND mistake NOT GLOB '* '
          AND instr(mistake, char(0)) = 0 AND instr(mistake, char(10)) = 0 AND instr(mistake, char(13)) = 0 ),

  tomorrow TEXT NOT NULL
  CONSTRAINT day_review_tomorrow_is_one_short_line
  CHECK ( typeof(tomorrow) = 'text' AND length(tomorrow) <= 120 AND tomorrow NOT GLOB ' *' AND tomorrow NOT GLOB '* '
          AND instr(tomorrow, char(0)) = 0 AND instr(tomorrow, char(10)) = 0 AND instr(tomorrow, char(13)) = 0 ),

  discipline INTEGER
  CONSTRAINT day_review_discipline_is_1_to_5
  CHECK ( discipline IS NULL OR (typeof(discipline) = 'integer' AND discipline BETWEEN 1 AND 5) ),

  tomorrow_seen_at TEXT
  CONSTRAINT day_review_seen_at_is_an_instant
  CHECK ( tomorrow_seen_at IS NULL
          OR (unixepoch(tomorrow_seen_at) IS NOT NULL
              AND (tomorrow_seen_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR tomorrow_seen_at GLOB '*Z')) ),

  created_at TEXT NOT NULL
  CONSTRAINT day_review_created_at_is_an_instant
  CHECK ( unixepoch(created_at) IS NOT NULL AND (created_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR created_at GLOB '*Z') ),

  updated_at TEXT NOT NULL
  CONSTRAINT day_review_updated_at_is_an_instant
  CHECK ( unixepoch(updated_at) IS NOT NULL AND (updated_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR updated_at GLOB '*Z') ),

  CONSTRAINT day_review_is_one_per_account_and_day
  UNIQUE (account_id, day)
);

-- ## 2. `day_review_snapshots` — the day's computed facts, frozen
--
-- Written with the review, and again each time he presses "take the snapshot again" after a later edit. A row is never
-- updated and never deleted on its own: the older ones are kept, and the review's current snapshot is its newest.
--
--   taken_at       when it was computed — and when the journal was found reconciled, in the same request
--   app_commit     the commit of the build that computed it (`/api/health`'s `commit`); NULL when that is not known
--   journal_minor  the two balances that were found equal, to the cent, when it was taken. A review exists only for a
--   mt5_minor      reconciled day, so the CHECK holds them equal: a snapshot of an unreconciled journal cannot be stored
--   facts          the computed part, as JSON (`DayFactsSchema`, which carries its own `facts_version`)
--
-- Neither balance is read back into any figure (rule 2): they are a record of what was true when the facts were frozen.

CREATE TABLE day_review_snapshots (
  id TEXT PRIMARY KEY
  CONSTRAINT day_review_snapshot_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  review_id TEXT NOT NULL REFERENCES day_reviews(id) ON DELETE CASCADE,

  taken_at TEXT NOT NULL
  CONSTRAINT day_review_snapshot_taken_at_is_an_instant
  CHECK ( unixepoch(taken_at) IS NOT NULL AND (taken_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR taken_at GLOB '*Z') ),

  app_commit TEXT
  CONSTRAINT day_review_snapshot_commit_is_a_commit
  CHECK ( app_commit IS NULL OR (typeof(app_commit) = 'text' AND length(app_commit) = 40 AND app_commit NOT GLOB '*[^0-9a-f]*') ),

  journal_minor INTEGER NOT NULL
  CONSTRAINT day_review_snapshot_journal_is_an_integer
  CHECK ( typeof(journal_minor) = 'integer' ),

  mt5_minor INTEGER NOT NULL
  CONSTRAINT day_review_snapshot_is_of_a_reconciled_journal
  CHECK ( typeof(mt5_minor) = 'integer' AND mt5_minor = journal_minor ),

  facts TEXT NOT NULL
  CONSTRAINT day_review_snapshot_facts_are_an_object
  CHECK ( json_valid(facts) AND json_type(facts) = 'object' )
);

CREATE INDEX idx_day_review_snapshots_review ON day_review_snapshots(review_id, taken_at);
