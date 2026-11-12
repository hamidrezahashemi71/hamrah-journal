-- 0066 — what a #note's paragraphs are: a heading, a list line, a quote, a code line, and which way each reads (NOTE-1A,
-- the owner's NOTE-1 decision of 2026-11-10 and his plan-mode ruling R3 of 2026-11-12; D-965).
--
-- WHY. NOTE-1 makes #note his writing tool — "remove his need for Word": headings, lists, quote and code blocks and a
-- direction per paragraph, written in the journal's own editor, kept, and read back on the read screen and in day.md.
--
-- WHAT CHANGES, AND ONLY THIS: one column, NULL on every existing row — `body_blocks`, a JSON list of entries, one per
-- paragraph (a line of the body) that carries an attribute (`shared/text-blocks/blocks.ts`). An added column, so no
-- rebuild (D-227, D-232): the CHECK names no other row and holds on every existing one, which is NULL. 0058's shape.
--
-- Beside the text, never inside it, as `body_marks` is (D-913): `body` stays exactly what he typed, so every reader of
-- it — the folded line, a reminder, a copy, the history, the has-reason check — is untouched, and a note he never
-- formatted is drawn byte for byte as before. That the entries fit the text is a rule about the text as well, which a
-- CHECK on JSON cannot read; `CardSchema` holds it on every write and every backup. Which kinds may carry it is the
-- registry's (`writing: 'editor'` — the #note today); no CHECK names a kind, so a second kind is not a cards rebuild.
--
-- Not watched by the card's history (presentation, as the marks are): no revision of its own.
--
-- Applied to his journal only by `pnpm db:migrate`, which takes a full image of the database first (D-261b, D-294).

ALTER TABLE cards ADD COLUMN body_blocks TEXT DEFAULT NULL
  CONSTRAINT body_blocks_is_a_list
  CHECK ( body_blocks IS NULL OR (json_valid(body_blocks) AND json_type(body_blocks) = 'array') );
