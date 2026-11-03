-- 0058 — his marks on a card's text: size, colour, bold (READ-1, owner's ruling (a) of 2026-11-02 14:51).
--
-- WHY. On the read screen he selects words and sets their size, colour or weight; "formatting PERSISTS — stored markup on
-- the card, visible in the feed and in exports too".
--
-- WHAT CHANGES, AND ONLY THIS: one column, NULL on every existing row — `body_marks`, a JSON list of runs of the body
-- (UTF-16 offsets, each with at least one style; `shared/text-marks/marks.ts`). Every kind's, as the text is. An added
-- column, so no rebuild (D-227, D-232): the CHECK names no other row and holds on every existing one, which is NULL.
--
-- Beside the text, never inside it: `body` stays exactly what he typed, so every reader of it — the has-reason check,
-- the folded line, a reminder, the scenario parser, a copy, the history — is untouched. That the runs fit the text is a
-- rule about the text as well, which a CHECK on JSON cannot read; `CardSchema` holds it on every write and every backup.
--
-- Not watched by the card's history (presentation, as ★ is): no revision, and never a #live.
--
-- Applied to his journal only by `pnpm db:migrate`, which takes a full image of the database first (D-261b, D-294).

ALTER TABLE cards ADD COLUMN body_marks TEXT DEFAULT NULL
  CONSTRAINT body_marks_is_a_list
  CHECK ( body_marks IS NULL OR (json_valid(body_marks) AND json_type(body_marks) = 'array') );
