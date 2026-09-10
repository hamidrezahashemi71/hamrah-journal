-- 0001_init — the SPEC.md §3 data model.
--
-- Migrations are APPEND-ONLY. Never edit this file once it has run anywhere; add a new
-- numbered file instead. The numeric prefix is zero-padded because the runner applies
-- files in lexicographic order.
--
-- Note what is absent, deliberately:
--   * no balance column — the balance is derived from RESULT cards every time (D-003)
--   * no months or days tables — a month is a query over cards.day (SPEC.md §3)
--   * no hashtag column — the hashtag is a fixed rendering of kind, held in the registry

CREATE TABLE accounts (
  id                    TEXT PRIMARY KEY,
  name                  TEXT NOT NULL,
  account_type          TEXT NOT NULL CHECK (account_type IN ('DEMO','LIVE','PROP')),
  broker                TEXT NOT NULL,
  currency              TEXT NOT NULL DEFAULT 'USD',
  opened_on             TEXT NOT NULL,             -- 'YYYY-MM-DD' local
  initial_balance_minor INTEGER NOT NULL,          -- integer cents, never a float
  created_at            TEXT NOT NULL,             -- ISO-8601 with offset
  updated_at            TEXT NOT NULL
);

CREATE TABLE cards (
  id            TEXT PRIMARY KEY,
  account_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day           TEXT NOT NULL,                     -- 'YYYY-MM-DD' LOCAL journal day
  kind          TEXT NOT NULL,
  occurred_at   TEXT NOT NULL,                     -- ISO-8601 with offset; auto on create, editable
  timeframe     TEXT,                              -- 'M1','M5','M15','M45','H1','H4','D1','W1'
  body          TEXT NOT NULL DEFAULT '',
  profit_minor  INTEGER,                           -- RESULT only
  loss_minor    INTEGER,                           -- RESULT only
  sort_index    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,

  CHECK (kind IN ('ANALYSIS','TRADE','RESULT','NOTE')),
  CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  -- SPEC §3 writes this as `profit_minor >= 0 AND loss_minor >= 0`. That is not enough:
  -- a CHECK only rejects a row when it evaluates to FALSE, and `NULL >= 0` is NULL, so a
  -- RESULT card with NULL money columns evaluated to NULL and was accepted. The explicit
  -- IS NOT NULL tests close that hole. See ARCHITECTURE.md D-018.
  CHECK ( (kind =  'RESULT' AND profit_minor IS NOT NULL AND loss_minor IS NOT NULL
                            AND profit_minor >= 0 AND loss_minor >= 0)
       OR (kind <> 'RESULT' AND profit_minor IS NULL AND loss_minor IS NULL) ),
  CHECK ( kind IN ('ANALYSIS','TRADE') OR timeframe IS NULL )
);
CREATE INDEX idx_cards_account_day ON cards(account_id, day, sort_index);

CREATE TABLE card_images (
  id            TEXT PRIMARY KEY,
  card_id       TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  file_path     TEXT NOT NULL,                     -- relative to data/media/
  thumb_path    TEXT,                              -- relative; ~400px WebP
  original_name TEXT,
  mime_type     TEXT NOT NULL,
  byte_size     INTEGER NOT NULL,
  width         INTEGER,
  height        INTEGER,
  sort_index    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);
CREATE INDEX idx_images_card ON card_images(card_id, sort_index);
