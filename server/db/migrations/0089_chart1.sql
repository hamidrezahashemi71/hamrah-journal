-- 0089 — CHART-1: his levels for the MetaTrader chart, and PLAN-CANCEL-1B's two plan lines on the one state (his note
-- #N-X4FHS items 2 and 9; ruled 2026-11-25 17:27; D-1126).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. He types or pastes his levels into «پنل پلن‌ها» — a price or a range and its meaning — and the journal writes them
-- for «Hamrah Prep» to draw (`levels_<login>_<SYMBOL>.csv`, the way PLAN-LINES-1 built for his plans). A level is his
-- typed data with a life of its own: several a day per symbol, kept past its day or not (Q1 = A), removed and brought
-- back. And a #plan's two level lines — the order's price condition («C») and the plan's invalidation («I») — are two
-- more switches of the plan's one state, `plan_chart_lines` (D-1068: widened, never doubled).
--
-- WHAT CHANGES, AND ONLY THIS: two columns on `plan_chart_lines`, by ADD COLUMN with their flag CHECKs (the widening
-- `migrate-plan-chart-lines.integration.test.ts` demonstrates) — every existing row reads 0 in both, as it means today;
-- one new table, `chart_levels`, and two indexes. No table is rebuilt; no row is moved or rewritten; nothing references
-- the new table. Applied to his journal only by `pnpm db:migrate` (D-294) through his release, which takes the
-- pre-migration image first.
--
-- ## `plan_chart_lines` — two more lines
--
--   show_cancel        1 = the order's price-condition level is drawn while the order may be in MetaTrader
--   show_invalidation  1 = the plan's invalidation is drawn while its order or its trade is live
--
-- Off by default. Written only by a send he ticks (CHART-1's commit 11, inside the send's one transaction). They are
-- never gated on the three price lines: a plan off the chart keeps them, so a row may be (1,1,1,c,i); the row is
-- deleted only when all five are at their defaults (`isAllDefault`).
--
-- ## `chart_levels` — one row per level he drew
--
--   day            the account's day it was drawn on, by the header's rule (`headerCallDay`: the broker day by its
--                  measured clock; his own day for an account bound to no login) — the file's day
--   price_scaled   the price (a line) or a zone's lower edge, at `price_scale` — never a float
--   upper_scaled   a zone's upper edge, strictly above; null for a line
--   price_scale    the instrument's multiplier when it was written (100 for XAUUSD on one broker, 1000 on another):
--                  if the instrument's scale ever changes, the writer skips the row instead of drawing it ten times off
--   label          his meaning as typed, ≤ 120 characters, one clean line (the file is CRLF-delimited and the indicator
--                  reads the label as the row's last field)
--   kind           RESISTANCE · SUPPORT · ZONE · NOTE — only its colour and style; null = none
--   kept           1 = drawn after its day too, until he removes it (Q1 = A, «بعد از امروز بماند»)
--   source_card_id the #analysis it came from — CHART-1D's; null in CHART-1; set null if that card is destroyed
--   position       his order in the panel (the server's to assign)
--   created_at · updated_at · removed_at   UTC; `removed_at` set = removed (soft: the undo brings back the same row;
--                  §11.3 — kept whether or not the undo is built)
--
-- A level is never deleted alone: only with its account (CASCADE). It is a child of `instruments(account_id, symbol)`
-- with no action, as cards are (0027): no runtime path deletes an instrument — a restore clears them after the accounts.
-- It is counted in the account's delete confirmation (rule 6) while not removed.
--
-- Every instant is a UTC `toISOString()` (`…Z`, 24 characters) or the same without its milliseconds (20) — 0088's rule,
-- so SQLite and `Date.parse` read every instant alike — and is compared through unixepoch(…, 'subsec'), never as text.
-- Its length is counted in bytes too, so nothing hides after a NUL. A writer whose clock stepped back must clamp
-- `updated_at` and `removed_at` to `created_at` (the CHECKs refuse an earlier one; never a 500).

ALTER TABLE plan_chart_lines ADD COLUMN show_cancel INTEGER NOT NULL DEFAULT 0
  CONSTRAINT chart_lines_cancel_is_a_flag CHECK ( show_cancel IN (0, 1) );

ALTER TABLE plan_chart_lines ADD COLUMN show_invalidation INTEGER NOT NULL DEFAULT 0
  CONSTRAINT chart_lines_invalidation_is_a_flag CHECK ( show_invalidation IN (0, 1) );

CREATE TABLE chart_levels (
  id TEXT PRIMARY KEY
  CONSTRAINT chart_level_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  symbol TEXT NOT NULL,

  day TEXT NOT NULL
  CONSTRAINT chart_level_day_is_a_day
  CHECK ( day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(day) = day ),

  price_scaled INTEGER NOT NULL
  CONSTRAINT chart_level_price_is_a_positive_integer
  CHECK ( typeof(price_scaled) = 'integer' AND price_scaled > 0 ),

  upper_scaled INTEGER
  CONSTRAINT chart_level_upper_is_above_its_price
  CHECK ( upper_scaled IS NULL OR ( typeof(upper_scaled) = 'integer' AND upper_scaled > price_scaled ) ),

  price_scale INTEGER NOT NULL
  CONSTRAINT chart_level_scale_is_a_power_of_ten
  CHECK ( typeof(price_scale) = 'integer' AND price_scale IN (1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000) ),

  -- One clean line: trimmed, ≤ 120 characters, no C0 or C1 control (TAB, CR and LF among them), no U+2028 / U+2029 —
  -- and no NUL first, which would end SQLite's reading of the rest (`length` and GLOB stop at it; the reviewer, 2026-12-03).
  label TEXT NOT NULL
  CONSTRAINT chart_level_label_is_one_clean_line
  CHECK ( typeof(label) = 'text' AND instr(CAST(label AS BLOB), x'00') = 0 AND length(label) <= 120 AND label = trim(label)
          AND label NOT GLOB ( '*[' || char(1) || '-' || char(31) || char(127) || '-' || char(159) || char(8232) || char(8233) || ']*' ) ),

  kind TEXT
  CONSTRAINT chart_level_kind_is_known
  CHECK ( kind IS NULL OR kind IN ('RESISTANCE', 'SUPPORT', 'ZONE', 'NOTE') ),

  kept INTEGER NOT NULL DEFAULT 0
  CONSTRAINT chart_level_kept_is_a_flag
  CHECK ( kept IN (0, 1) ),

  source_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,

  position INTEGER NOT NULL
  CONSTRAINT chart_level_position_is_a_count
  CHECK ( typeof(position) = 'integer' AND position >= 0 ),

  created_at TEXT NOT NULL
  CONSTRAINT chart_level_created_is_utc
  CHECK ( length(CAST(created_at AS BLOB)) IN (20, 24) AND ( created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z' OR created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z' )
          AND unixepoch(created_at, 'subsec') IS NOT NULL ),

  updated_at TEXT NOT NULL
  CONSTRAINT chart_level_updated_is_utc_and_not_before_it
  CHECK ( length(CAST(updated_at AS BLOB)) IN (20, 24) AND ( updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z' OR updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z' )
          AND unixepoch(updated_at, 'subsec') IS NOT NULL
          AND unixepoch(updated_at, 'subsec') >= unixepoch(created_at, 'subsec') ),

  removed_at TEXT
  CONSTRAINT chart_level_removed_is_utc_and_not_before_it
  CHECK ( removed_at IS NULL OR ( length(CAST(removed_at AS BLOB)) IN (20, 24) AND ( removed_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z' OR removed_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z' )
          AND unixepoch(removed_at, 'subsec') IS NOT NULL
          AND unixepoch(removed_at, 'subsec') >= unixepoch(created_at, 'subsec') ) ),

  -- No action, as `cards` (0027): a symbol the account does not define is refused.
  CONSTRAINT chart_level_symbol_is_its_accounts
  FOREIGN KEY (account_id, symbol) REFERENCES instruments(account_id, symbol)
);

-- Serves the file's read (an account's symbol: its day, and the kept ones), the account's CASCADE and the instrument FK.
CREATE INDEX idx_chart_levels_account_symbol_day ON chart_levels (account_id, symbol, day);

-- Serves a card's permanent delete (SET NULL).
CREATE INDEX idx_chart_levels_source_card ON chart_levels (source_card_id);
