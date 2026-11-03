-- 0059 — the lesson library: «درس‌ها» and the log of when a lesson was shown (MENTOR-1A; the owner's brief of 2026-11-03
-- and his plan-mode rulings, D-916 …).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. Steenbarger's third trait — successful traders learned from mentors. His lessons are scattered over chats, docs,
-- video notes and his own cards, and none reaches him at the moment it matters. One library, each lesson in his words
-- and tied to its source; MENTOR-1B shows one as a tip by a fixed rule and writes what he answered. This file holds the
-- two tables only — `HAMRAH_MENTOR_LIBRARY_SPEC.md` §3, merged with its 21-Oct amendment (polarity) by his ruling.
--
-- WHAT CHANGES, AND NOTHING ELSE. Two new tables, one trigger. No table is rebuilt, no row is deleted, no value a journal
-- holds is changed. Applied to a journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first
-- (D-261b). Nothing is seeded: his seed lessons arrive through the importer, by his own press, as drafts (D-917).
--
-- ## 1. `lessons`
--
--   user_id          1. The schema's first: kept as the spec writes it, so a second user is a value, not a redesign
--                    (constraint C1). Nothing reads or writes it; it is not in a backup (D-916).
--   account_id       NULL: every account's (the library is the journal's). An account's own goes with it (CASCADE),
--                    and its delete confirmation counts it (rule 6).
--   text_fa          the lesson in his words: one line, no space at either end, 1–280 characters
--   detail_fa        a longer note — for an imported mentor's tip, the original in its own language
--   source_kind      MENTOR · BOOK · VIDEO · STUDY · OWN_JOURNAL · CLAUDE
--   mentor           one line, 1–40 — a mentor's name, or «خودم»
--   source_ref       book and chapter, video and minute, a file, a URL — one line, at most 300
--   from_card_id     the card it was promoted from. SET NULL when that card is destroyed: his words outlive it.
--   from_day_review  the reviewed day it was promoted from. Never both.
--   triggers         a JSON list of the trigger codes of `shared/lessons/triggers.ts` — the exact codes are held by the
--                    schema in `shared/` on every write and restore; a new code is a registry entry, never a migration
--   polarity         STRENGTH (to repeat) · WEAKNESS (to avoid) — the 21-Oct amendment (G-RES)
--   pinned           0/1 — a pinned lesson enters the day-start rotation (MENTOR-1B)
--   status           ACTIVE · DRAFT · ARCHIVED — a draft is never shown as a tip; an import makes drafts only
--   deleted_at       soft delete (rule 5): every read leaves such a row out. No press writes it yet — 1C's «discard»
--                    brings the delete and its undo (scope-warden, D-918).
--
-- One index: the card a lesson came from, which the card's destruction looks up for its SET NULL. The library itself is
-- read whole (it is hundreds of rows, not thousands).

CREATE TABLE lessons (
  id TEXT PRIMARY KEY
  CONSTRAINT lesson_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  user_id INTEGER NOT NULL DEFAULT 1
  CONSTRAINT lesson_user_is_an_id
  CHECK ( typeof(user_id) = 'integer' AND user_id >= 1 ),

  account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,

  text_fa TEXT NOT NULL
  CONSTRAINT lesson_text_is_one_short_line
  CHECK ( typeof(text_fa) = 'text' AND length(trim(text_fa)) >= 1 AND length(text_fa) <= 280
          AND text_fa NOT GLOB ' *' AND text_fa NOT GLOB '* '
          AND instr(text_fa, char(0)) = 0 AND instr(text_fa, char(10)) = 0 AND instr(text_fa, char(13)) = 0 ),

  detail_fa TEXT
  CONSTRAINT lesson_detail_is_text
  CHECK ( detail_fa IS NULL OR (typeof(detail_fa) = 'text' AND length(trim(detail_fa)) >= 1 AND length(detail_fa) <= 2000
          AND instr(detail_fa, char(0)) = 0) ),

  source_kind TEXT NOT NULL
  CONSTRAINT lesson_source_kind_is_known
  CHECK ( source_kind IN ('MENTOR', 'BOOK', 'VIDEO', 'STUDY', 'OWN_JOURNAL', 'CLAUDE') ),

  mentor TEXT NOT NULL
  CONSTRAINT lesson_mentor_is_one_short_line
  CHECK ( typeof(mentor) = 'text' AND length(trim(mentor)) >= 1 AND length(mentor) <= 40
          AND mentor NOT GLOB ' *' AND mentor NOT GLOB '* '
          AND instr(mentor, char(0)) = 0 AND instr(mentor, char(10)) = 0 AND instr(mentor, char(13)) = 0 ),

  source_ref TEXT
  CONSTRAINT lesson_source_ref_is_one_line
  CHECK ( source_ref IS NULL OR (typeof(source_ref) = 'text' AND length(trim(source_ref)) >= 1 AND length(source_ref) <= 300
          AND source_ref NOT GLOB ' *' AND source_ref NOT GLOB '* '
          AND instr(source_ref, char(0)) = 0 AND instr(source_ref, char(10)) = 0 AND instr(source_ref, char(13)) = 0) ),

  from_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,

  from_day_review TEXT
  CONSTRAINT lesson_from_day_review_is_a_day
  CHECK ( from_day_review IS NULL OR from_day_review GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  triggers TEXT NOT NULL DEFAULT '[]'
  CONSTRAINT lesson_triggers_are_a_list
  CHECK ( json_valid(triggers) AND json_type(triggers) = 'array' ),

  polarity TEXT NOT NULL
  CONSTRAINT lesson_polarity_is_known
  CHECK ( polarity IN ('STRENGTH', 'WEAKNESS') ),

  pinned INTEGER NOT NULL DEFAULT 0
  CONSTRAINT lesson_pinned_is_a_flag
  CHECK ( pinned IN (0, 1) ),

  status TEXT NOT NULL DEFAULT 'ACTIVE'
  CONSTRAINT lesson_status_is_known
  CHECK ( status IN ('ACTIVE', 'DRAFT', 'ARCHIVED') ),

  created_at TEXT NOT NULL
  CONSTRAINT lesson_created_at_is_an_instant
  CHECK ( unixepoch(created_at) IS NOT NULL AND (created_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR created_at GLOB '*Z') ),

  updated_at TEXT NOT NULL
  CONSTRAINT lesson_updated_at_is_an_instant
  CHECK ( unixepoch(updated_at) IS NOT NULL AND (updated_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR updated_at GLOB '*Z') ),

  deleted_at TEXT
  CONSTRAINT lesson_deleted_at_is_an_instant
  CHECK ( deleted_at IS NULL OR (unixepoch(deleted_at) IS NOT NULL AND (deleted_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR deleted_at GLOB '*Z')) ),

  CONSTRAINT lesson_has_one_source_at_most
  CHECK ( from_card_id IS NULL OR from_day_review IS NULL )
);

CREATE INDEX idx_lessons_from_card ON lessons(from_card_id);

-- ## 2. `lesson_impressions` — one row each time a lesson is shown (MENTOR-1B writes them; nothing does yet)
--
--   account_id     the account it was shown on — it goes with it (CASCADE), and is not counted in its delete
--                  confirmation: a log of what the journal showed, not something he wrote (as SIG-C's rows, 0056)
--   broker_day     the broker day it was shown on
--   slot           where it was shown; trigger_code why. Both are codes of `shared/lessons/triggers.ts`, held exactly by
--                  the schema in `shared/`; the table holds their shape only, so a new slot (SMB7's toast) or a new
--                  trigger is a registry entry, never a rebuilt table (D-916)
--   response       USEFUL · NOT_NOW, or NULL until he answers; responded_at set exactly with it
--
-- **Append-only, in the schema**: the trigger below refuses every UPDATE but one — an unanswered impression taking its
-- response, once. Rows leave only with their lesson or their account (CASCADE); no DELETE trigger, so those pass.

CREATE TABLE lesson_impressions (
  id TEXT PRIMARY KEY
  CONSTRAINT lesson_impression_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  broker_day TEXT NOT NULL
  CONSTRAINT lesson_impression_broker_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  slot TEXT NOT NULL
  CONSTRAINT lesson_impression_slot_is_a_code
  CHECK ( typeof(slot) = 'text' AND length(slot) BETWEEN 1 AND 40 AND slot NOT GLOB '*[^A-Z_]*' ),

  trigger_code TEXT NOT NULL
  CONSTRAINT lesson_impression_trigger_is_a_code
  CHECK ( typeof(trigger_code) = 'text' AND length(trigger_code) BETWEEN 1 AND 40 AND trigger_code NOT GLOB '*[^A-Z_]*' ),

  shown_at TEXT NOT NULL
  CONSTRAINT lesson_impression_shown_at_is_an_instant
  CHECK ( unixepoch(shown_at) IS NOT NULL AND (shown_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR shown_at GLOB '*Z') ),

  response TEXT
  CONSTRAINT lesson_impression_response_is_known
  CHECK ( response IS NULL OR response IN ('USEFUL', 'NOT_NOW') ),

  responded_at TEXT
  CONSTRAINT lesson_impression_responded_at_is_an_instant
  CHECK ( responded_at IS NULL OR (unixepoch(responded_at) IS NOT NULL AND (responded_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR responded_at GLOB '*Z')) ),

  CONSTRAINT lesson_impression_response_has_its_time
  CHECK ( (response IS NULL) = (responded_at IS NULL) )
);

CREATE INDEX idx_lesson_impressions_lesson ON lesson_impressions(lesson_id);

CREATE INDEX idx_lesson_impressions_account_day ON lesson_impressions(account_id, broker_day);

CREATE TRIGGER lesson_impression_is_append_only
BEFORE UPDATE ON lesson_impressions
WHEN OLD.response IS NOT NULL
  OR NEW.id IS NOT OLD.id OR NEW.lesson_id IS NOT OLD.lesson_id OR NEW.account_id IS NOT OLD.account_id
  OR NEW.broker_day IS NOT OLD.broker_day OR NEW.slot IS NOT OLD.slot OR NEW.trigger_code IS NOT OLD.trigger_code
  OR NEW.shown_at IS NOT OLD.shown_at
BEGIN
  SELECT RAISE(ABORT, 'lesson_impressions is append-only: an impression takes its response once, and nothing else changes');
END;
