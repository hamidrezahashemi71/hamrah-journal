-- 0082 — his tags on a lesson, from his tags' own lists (TAG-2; his note #N-86QQX items 6 and 5, 2026-11-23; his
-- plan-mode ruling of 2026-11-23: every account's tags; D-1084).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. Every card kind carries his tags (0036); a lesson of «درس‌ها» carried none. His habits — «تفکر عمیق», «ویدیو»,
-- «پادکست» — are where a lesson came from or belongs: ordinary tags on the lesson (his ruling of 2026-11-23 14:46,
-- reading A — no trigger codes, and a `#word` typed in a text is not a tag), filtered on the lessons page.
--
-- WHAT CHANGES, AND ONLY THIS: one new table and its index. No table is rebuilt, no row is moved or rewritten, nothing
-- is back-filled — every lesson reads as carrying no tag. Applied to a journal only by `pnpm db:migrate` (D-294), which
-- takes the pre-migration image first (D-261b).
--
-- ## `lesson_tags` — which of his tags a lesson carries (D-1084)
--
-- `card_tags`' shape and checks (0036). Several per lesson, each once. **Any account's tag may sit on any lesson**: the
-- library is the journal's (0059: a lesson of no account is every account's) and his tags are per account, so the
-- lessons page offers every account's (his ruling) — there is no cross-account rule to hold, and neither the writer nor
-- a restore's pre-flight reads `lessons.account_id`. No `account_id` here: a tag carries its own (constraint C1).
--
-- Goes with its lesson and with its tag (ON DELETE CASCADE): a lesson removed for good (the restore's clear, an
-- account's own lesson with its account) or a tag removed with its account — whose delete confirmation says how many
-- lessons lose a tag (rule 6, `tagged_lessons`). A lesson marked deleted keeps its rows, as a card in the bin does.
-- Written by one writer, `setLessonTags`, and by a restore. Tagging is not a lesson edit: it never moves the lesson's
-- `updated_at` (D-594's rule).

CREATE TABLE lesson_tags (
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,

  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,

  added_at TEXT NOT NULL
  CONSTRAINT lesson_tag_added_at_is_an_instant
  CHECK ( unixepoch(added_at) IS NOT NULL AND (added_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR added_at GLOB '*Z') ),

  PRIMARY KEY (lesson_id, tag_id)
);

CREATE INDEX idx_lesson_tags_tag ON lesson_tags(tag_id);
