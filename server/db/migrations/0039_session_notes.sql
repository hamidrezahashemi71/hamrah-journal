-- 0039 — his note on each trading session (FIELD-3; owner's brief of 2026-10-19, D-637).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. «سشن‌های معاملاتی» shows which exchange sessions are open now; Settings → «سشن‌ها» lets him keep one short line
-- per session — what he watches for in it — shown in the session line's tooltip. It is his writing, so it lives in the
-- journal and every backup carries it, not in the browser.
--
-- WHAT CHANGES, AND NOTHING ELSE. One new table. No table is rebuilt, no row is deleted, and no value a journal already
-- holds is changed. Applied to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first
-- (D-261b).
--
-- ## `session_notes` — one line per session, or none (D-637)
--
-- A row per session he wrote a note for; an empty note is no row (a save of an empty line deletes it). The journal's,
-- not an account's — the sessions are the market's — so nothing cascades, and an account's delete leaves them.
--
--   session     the session's id: the registry `shared/sessions/sessions.ts` (`SESSION_IDS`), the same five, in order
--   note        his note, one line of at most 200 characters, no space at either end
--   updated_at  when he last saved it, an instant with its offset

CREATE TABLE session_notes (
  session TEXT PRIMARY KEY
  CONSTRAINT session_note_session_is_known
  CHECK ( session IN ('sydney', 'tokyo', 'london', 'new_york', 'london_new_york') ),

  note TEXT NOT NULL
  CONSTRAINT session_note_is_one_short_line
  CHECK ( typeof(note) = 'text' AND length(note) BETWEEN 1 AND 200 AND note NOT GLOB ' *' AND note NOT GLOB '* '
          AND instr(note, char(0)) = 0 AND instr(note, char(9)) = 0 AND instr(note, char(10)) = 0 AND instr(note, char(13)) = 0 ),

  updated_at TEXT NOT NULL
  CONSTRAINT session_note_updated_at_is_an_instant
  CHECK ( unixepoch(updated_at) IS NOT NULL AND (updated_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR updated_at GLOB '*Z') )
);
