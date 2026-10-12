-- 0025 — who wrote an #analysis or a #note, and where a pasted one was copied from (session UX-4, D-467 …).
--
-- Migrations are APPEND-ONLY. Never edit this file once it has run anywhere; add a new numbered file instead.
--
--   author                'AI', from the form                               NULL = his own
--   author_label          which AI, in his words ('Claude'), 1 to 24 chars  NULL = not said; only beside author = 'AI'
--   copied_from_account   the source account's name as it was at the paste  NULL = not a copy
--   copied_from_day       the source card's journal day                     NULL with the account
--
-- ## Why a blank author is "mine" (owner's ruling, 2026-10-12, D-467)
--
-- ARCHITECTURE.md §6 says a blank is never read as an answer. This is the stated exception: the journal has one
-- writer, the marked case is the exception, and every card written before today is his. What a later reader may claim
-- from a NULL is "not marked AI" and nothing stronger. So there is no 'ME' value to store and nothing to back-fill.
--
-- ## Why the origin is two plain columns and not a foreign key (D-468)
--
-- A reference to the source card would have to survive its soft delete, its destruction fifteen seconds later
-- (`ON DELETE SET NULL` would then erase the one thing the line says), its account's cascade and a restore's insert
-- order across accounts. The line reads "copied from <account> · <day>", so those two facts are kept as they were.
-- Written once, by the paste (`server/http/card-copy.ts`); no form or route may send them (`card-input.ts`) and no
-- UPDATE names them (`NEVER_UPDATED`).
--
-- None of the four is money, a link or a broker fact. No balance term, P/L term or statistic names them.
--
-- `ALTER TABLE … ADD COLUMN` only — the shape of 0012, 0017, 0023 and 0024. No rebuild, no DROP TABLE. Every existing
-- row reads NULL for all four. A CHECK naming another column is allowed on ADD COLUMN (D-227) and is tested against
-- the rows already there; all four are NULL on every one of them, so all pass. `author` is added before
-- `author_label`, and `copied_from_account` before `copied_from_day`, because each second column's CHECK names the first.
--
-- ## The CHECKs, each named so `refusedBy` can say which fired
--
-- - Each column is an #analysis's or a #note's only — the two kinds whose payload declares it (`card.ts` reads that
--   off the registry). The label and the day reach the kind through the column each is tied to.
-- - The author is one known word. A label needs it, is 1 to 24 characters, and has no space at either end — the
--   strings `AuthorLabelSchema` takes, exactly.
-- - The origin's two halves are null together; the account's name is not empty and the day has a day's shape.
--
-- Applied to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).

ALTER TABLE cards ADD COLUMN author TEXT
  CONSTRAINT author_only_on_an_analysis_or_a_note
  CHECK (author IS NULL OR kind IN ('ANALYSIS', 'NOTE'))
  CONSTRAINT author_is_known
  CHECK (author IS NULL OR author = 'AI');

ALTER TABLE cards ADD COLUMN author_label TEXT
  CONSTRAINT author_label_names_an_ai
  CHECK (author_label IS NULL OR author IS NOT NULL)
  CONSTRAINT author_label_is_short
  CHECK ( author_label IS NULL OR
          ( length(author_label) BETWEEN 1 AND 24
            AND author_label NOT GLOB ' *' AND author_label NOT GLOB '* '
            -- `length()` stops counting at a NUL, so a label holding one could be longer than it measures.
            AND instr(author_label, char(0)) = 0 ) );

ALTER TABLE cards ADD COLUMN copied_from_account TEXT
  CONSTRAINT copied_from_only_on_an_analysis_or_a_note
  CHECK (copied_from_account IS NULL OR kind IN ('ANALYSIS', 'NOTE'))
  CONSTRAINT copied_from_account_is_named
  CHECK (copied_from_account IS NULL OR copied_from_account <> '');

ALTER TABLE cards ADD COLUMN copied_from_day TEXT
  CONSTRAINT copied_from_names_both
  CHECK ((copied_from_day IS NULL) = (copied_from_account IS NULL))
  CONSTRAINT copied_from_day_is_a_day
  CHECK (copied_from_day IS NULL OR copied_from_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]');
