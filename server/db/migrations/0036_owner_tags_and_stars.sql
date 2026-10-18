-- 0036 — his own tags on any card, and a star (FIELD-1D; owner's brief of 2026-10-18, D-593…).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. The four fixed hashtags say what a card IS; he wants a second, free axis that says what it is ABOUT — a word he
-- chooses («news», «A+», «revenge») — and one mark for the cards worth coming back to. Both feed the day's filter.
-- Separate from setups (0029): «tagged trades» for the statistics still means a setup; an owner tag is never a setup.
--
-- WHAT CHANGES, AND NOTHING ELSE. Two new tables, their indexes, and one column added to `cards`. No table is rebuilt,
-- no row is deleted, and no value a journal already holds is changed: every existing card reads `starred = 0`. Applied
-- to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- ## `tags` — his tags, per account (D-593)
--
-- Created, renamed, recoloured and archived in Settings → «برچسب‌ها»; never deleted (an archived tag stays on the cards
-- that carry it and can be restored). A name is unique within its account regardless of capitals — archived ones too,
-- so an old name comes back by restoring it, not by a second tag. Capitals are SQLite's `NOCASE`: the 26 ASCII letters
-- and nothing else, and the schema folds exactly those (`foldTagName`, D-466 N1's rule — the schema and the table agree
-- in both directions). Goes with its account (ON DELETE CASCADE).
--
--   colour      one of the eight chip colours of the design palette (D-596)
--   emoji       optional, a few characters at most — what it is, is the form's to offer, not the schema's to judge
--   sort_order  where it sits in pickers and on a card; a new tag goes last

CREATE TABLE tags (
  id TEXT PRIMARY KEY
  CONSTRAINT tag_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  name TEXT NOT NULL
  CONSTRAINT tag_name_is_short_and_trimmed
  -- One line (data-integrity-reviewer): a break or a tab in a name would split the heading day.md writes it into.
  CHECK ( typeof(name) = 'text' AND name = trim(name) AND length(name) BETWEEN 1 AND 20 AND instr(name, char(0)) = 0
          AND instr(name, char(10)) = 0 AND instr(name, char(13)) = 0 AND instr(name, char(9)) = 0 ),

  colour TEXT NOT NULL
  CONSTRAINT tag_colour_is_a_chip_colour
  CHECK ( colour IN ('jade', 'clay', 'olive', 'gold', 'blue', 'teal', 'violet', 'slate') ),

  emoji TEXT
  CONSTRAINT tag_emoji_is_short
  CHECK ( emoji IS NULL OR (typeof(emoji) = 'text' AND length(emoji) BETWEEN 1 AND 8 AND emoji = trim(emoji)) ),

  archived_at TEXT
  CONSTRAINT tag_archived_at_is_an_instant
  CHECK ( archived_at IS NULL OR (unixepoch(archived_at) IS NOT NULL AND (archived_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR archived_at GLOB '*Z')) ),

  sort_order INTEGER NOT NULL
  CONSTRAINT tag_sort_order_is_a_place
  CHECK ( typeof(sort_order) = 'integer' AND sort_order >= 0 ),

  created_at TEXT NOT NULL
  CONSTRAINT tag_created_at_is_an_instant
  CHECK ( unixepoch(created_at) IS NOT NULL AND (created_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR created_at GLOB '*Z') )
);

CREATE UNIQUE INDEX uq_tags_account_name ON tags(account_id, name COLLATE NOCASE);

-- ## `card_tags` — which of his tags a card carries (D-593)
--
-- Several per card, each once. Goes with its card and with its tag (ON DELETE CASCADE) — a card in the bin keeps its
-- rows, so a restored card comes back with its tags (14e). That a tag is on cards of its OWN account is held by the
-- repository, the one writer, and by the restore's pre-flight, the one other way in (scope-warden: no trigger).
-- Tagging is not a card edit: it never moves the card's `updated_at` (D-594).

CREATE TABLE card_tags (
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,

  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,

  added_at TEXT NOT NULL
  CONSTRAINT card_tag_added_at_is_an_instant
  CHECK ( unixepoch(added_at) IS NOT NULL AND (added_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR added_at GLOB '*Z') ),

  PRIMARY KEY (card_id, tag_id)
);

CREATE INDEX idx_card_tags_tag ON card_tags(tag_id);

-- ## `cards.starred` — ★ (D-594)
--
-- One click, no confirm, and not a card edit: it never moves `updated_at` (so a sync's fingerprint of a hand-written
-- card is untouched). `ALTER TABLE … ADD COLUMN`, the shape of 0025; NOT NULL needs its DEFAULT here, and every
-- existing card reads 0.

ALTER TABLE cards ADD COLUMN starred INTEGER NOT NULL DEFAULT 0
  CONSTRAINT card_starred_is_a_flag
  CHECK ( starred IN (0, 1) );
