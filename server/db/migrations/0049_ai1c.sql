-- 0049 — which of his review answers came from Claude's evening draft, unedited (AI-1C; the owner's brief and plan-mode
-- ruling of 2026-10-30, D-828).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. After «پایان روز» Claude drafts his day review; he edits it and saves. STATS-1 must later tell his words from
-- Claude's — so the review records, per answer, whether he saved the draft's line as it was.
--
-- WHAT CHANGES, AND NOTHING ELSE. Three columns added to `day_reviews`. No table is rebuilt, no row is deleted, no value
-- a journal holds is changed. Every review written before this one reads 0 — true: no draft existed then. The draft
-- itself is NOT here: it is an answer in the day's «گفت‌وگو» (`ai_messages`, 0048). The facts are NOT touched: they are
-- computed from the cards, and an answer is not a card (no facts version bump — owner's ruling). Applied to his journal
-- only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- ## `day_reviews`, three columns
--
--   best_from_draft       1: «بهترین کار امروز» was saved exactly as the day's newest evening draft wrote it, and is not
--   mistake_from_draft       empty; 0 otherwise. Set by the server on every save of the answers — never sent by the
--   tomorrow_from_draft      page (`draftFlags`), so the page cannot say a line is his when it is Claude's, or the reverse.
--                         An empty answer is never the draft's: there is no line to have come from it.

ALTER TABLE day_reviews ADD COLUMN best_from_draft INTEGER NOT NULL DEFAULT 0
  CONSTRAINT day_review_best_from_draft_is_a_flag
  CHECK ( typeof(best_from_draft) = 'integer' AND best_from_draft IN (0, 1) AND (best_from_draft = 0 OR best <> '') );

ALTER TABLE day_reviews ADD COLUMN mistake_from_draft INTEGER NOT NULL DEFAULT 0
  CONSTRAINT day_review_mistake_from_draft_is_a_flag
  CHECK ( typeof(mistake_from_draft) = 'integer' AND mistake_from_draft IN (0, 1) AND (mistake_from_draft = 0 OR mistake <> '') );

ALTER TABLE day_reviews ADD COLUMN tomorrow_from_draft INTEGER NOT NULL DEFAULT 0
  CONSTRAINT day_review_tomorrow_from_draft_is_a_flag
  CHECK ( typeof(tomorrow_from_draft) = 'integer' AND tomorrow_from_draft IN (0, 1) AND (tomorrow_from_draft = 0 OR tomorrow <> '') );
