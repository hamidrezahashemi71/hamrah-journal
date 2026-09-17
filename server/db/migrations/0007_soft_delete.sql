-- 0007 — a deleted card is marked, not removed (`PROMPT_DAY14E.md` §1, D-218).
--
--   deleted_at   the instant it was deleted, ISO-8601 with its offset   NULL = not deleted
--
-- On 2026-09-16 he deleted a `#plan` by mistake and nothing could bring it back: the row went, the cascade took its
-- image rows, the files were unlinked, and `from_plan_card_id ON DELETE SET NULL` cut the trade recorded from it.
-- Deleting now sets this column and nothing else, so neither cascade fires and restoring is clearing it.
--
-- Which queries hide a deleted card — and the ones that deliberately do not — is `server/repository/card-visibility.ts`,
-- and a guard test holds every query against `cards` to it.
--
-- The CHECK accepts only an ISO-8601 date and time that carries its offset (or Z) and that SQLite can read as an
-- instant — `unixepoch` alone also takes '5' as a Julian day and a bare date (`data-integrity-reviewer`). A value the
-- row schema would refuse must not get into the table, because one such row makes every backup after it fail.
-- `unixepoch` of an argument is deterministic, so it is allowed in a CHECK; only 'now' is not.
--
-- `ALTER TABLE … ADD COLUMN` only, the shape of 0005 and 0006: no rebuild, no DROP TABLE, so none of the cascade
-- hazard in ARCHITECTURE.md §3. The deferred `cards` rebuild stays deferred. Existing rows read NULL — not deleted.
--
-- Written with `pnpm dev` and the logon server confirmed stopped, because `main.ts` migrates before it binds (D-089).

ALTER TABLE cards ADD COLUMN deleted_at TEXT
  CHECK (
    deleted_at IS NULL OR (
      unixepoch(deleted_at) IS NOT NULL
      AND deleted_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]*'
      AND (deleted_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR deleted_at GLOB '*Z')
    )
  );
