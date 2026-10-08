-- 0016 — an account can be archived (UX-1 item 4, D-366).
--
--   archived_at   the instant he archived it, ISO-8601 with its offset   NULL = not archived
--
-- An archived account leaves the accounts list and the switcher and keeps everything: its cards, their images, its
-- backups, its binding to a MetaTrader login. Archiving sets this column and nothing else; restoring it to the list is
-- clearing it. No row is deleted and no cascade can fire — a column, not a move to another table.
--
-- In the database, not in the browser: the owner's words were "keeps all its data and backups", so the state must
-- survive a restore from a backup and a second browser. A localStorage flag would come back unarchived silently.
--
-- The CHECK is 0007's for `deleted_at`, word for word: only an ISO-8601 date and time with its offset (or Z) that
-- SQLite can read as an instant — a value the row schema would refuse must not get into the table, because one such
-- row makes every backup after it fail.
--
-- `ALTER TABLE … ADD COLUMN` only, the shape of 0005–0008: no rebuild, no DROP TABLE, so none of the cascade hazard in
-- ARCHITECTURE.md §3. Existing rows read NULL — not archived. Applied to his journal only by `pnpm db:migrate` (D-294).

ALTER TABLE accounts ADD COLUMN archived_at TEXT
  CHECK (
    archived_at IS NULL OR (
      unixepoch(archived_at) IS NOT NULL
      AND archived_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]*'
      AND (archived_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR archived_at GLOB '*Z')
    )
  );
