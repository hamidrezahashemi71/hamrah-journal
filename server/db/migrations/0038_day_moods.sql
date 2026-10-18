-- 0038 — how he says he feels during the day (FIELD-1F; owner's brief and answers of 2026-10-18, D-612…).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. «حال و هوا» — one of eight fixed moods, picked from the header as the day goes on, with an optional one-line
-- note. Every change is kept, with its time, so a day reads as a sequence (آرام 08:05 ← عجول 10:40), and so §7 can later
-- read moods beside results — which is why the mood is one of eight values and never free text.
--
-- WHAT CHANGES, AND NOTHING ELSE. One new table. No table is rebuilt, no row is deleted, and no value a journal already
-- holds is changed. Applied to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first
-- (D-261b).
--
-- ## `day_moods` — every mood he set, kept (D-612)
--
-- Append-only: a change is a new row, nothing updates or deletes one; the latest of a day — by `at`, then `rowid` — is
-- the day's mood now. Setting the mood already in force writes nothing (the route's no-op, owner's answer Q3). Only the
-- current broker day takes one, by the same rule as the day's context (D-559).
--
--   broker_day  the broker day it belongs to — the journal's tab of the same date (D-541)
--   at          when he set it, in UTC (`…Z`)
--   mood        CALM آرام/متمرکز · CONFIDENT مطمئن · IMPATIENT بی‌قرار/عجول · HESITANT مردد/ترسیده ·
--               GREEDY حریص/FOMO · ANGRY عصبانی/انتقام‌جو · TIRED خسته · BORED بی‌حوصله
--   note        his note, one line of at most 80 characters, no space at either end; NULL when he wrote none
--
-- It goes with its account (ON DELETE CASCADE), and the account's delete confirmation counts it: he wrote it (rule 6).

CREATE TABLE day_moods (
  id TEXT PRIMARY KEY
  CONSTRAINT day_mood_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  broker_day TEXT NOT NULL
  CONSTRAINT day_mood_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  at TEXT NOT NULL
  CONSTRAINT day_mood_at_is_utc
  CHECK ( unixepoch(at) IS NOT NULL AND at GLOB '*Z' ),

  mood TEXT NOT NULL
  CONSTRAINT day_mood_is_known
  CHECK ( mood IN ('CALM', 'CONFIDENT', 'IMPATIENT', 'HESITANT', 'GREEDY', 'ANGRY', 'TIRED', 'BORED') ),

  note TEXT
  CONSTRAINT day_mood_note_is_one_short_line
  CHECK ( note IS NULL OR ( typeof(note) = 'text' AND length(note) BETWEEN 1 AND 80 AND note NOT GLOB ' *' AND note NOT GLOB '* '
          AND instr(note, char(0)) = 0 AND instr(note, char(9)) = 0 AND instr(note, char(10)) = 0 AND instr(note, char(13)) = 0 ) )
);

CREATE INDEX idx_day_moods_day ON day_moods(account_id, broker_day, at);
