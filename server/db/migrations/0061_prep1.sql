-- 0061 — the 09:30 prep the «Hamrah Prep» indicator computed, imported once and frozen (PREP-1; the owner's ruling of
-- 2026-11-09 11:23 "stage 1 is only reading numbers and computing — the computer and the app must do it", amended
-- 21:06: the indicator computes and writes a CSV, the journal imports it and recomputes nothing; D-937 … D-946).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. Stage 1 of his pre-market routine (`playbook\MARKET_PREP.md` §1) — the day's structure and its levels — is
-- arithmetic on closed bars. The MetaTrader indicator does it once, at the close of the 09:25 M5 bar, and writes
-- `Common\Files\HamrahJournal\prep\<login>_<SYMBOL>_<YYYYMMDD>.csv`. The journal reads that file, keeps what it says
-- exactly as it says it, and builds the system #analysis card «پرپ خودکار 09:30» from it. One computation, in one
-- place: the journal's own 09:30 reading stays SIG-A's `context_proposals`, and the card shows the two side by side.
--
-- WHAT CHANGES, AND NOTHING ELSE. Two new tables. No table is rebuilt, no row is changed or deleted, `cards` gains no
-- column. A day before 0061 has no prep — it is never back-filled. Applied to his journal only by `pnpm db:migrate`
-- (D-294), which takes the pre-migration image first (D-261b).
--
-- ## 1. `prep_runs` — one per account, broker day and symbol: the file's context row, and what became of it
--
--   account_id           whose terminal wrote it — the login in the file's name, matched to the account (C1)
--   broker_day           the broker day the indicator froze, `YYYY-MM-DD`, as the file says it
--   symbol               the chart's symbol, as the file says it
--   label                UP · DOWN · RANGE — the indicator's reading by SIG-A's rule (ratio ≥ 0.6 and ≥ 3 ATR); a day
--                        with fewer than 60 window bars writes no file, so there is no UNKNOWN here
--   ratio_bp             (close − open) / (high − low) of the 01:00–09:30 window, ten-thousandths, truncated
--   move_atr_hundredths  |close − open| / ATR(14, M5), hundredths, truncated — the same two figures, the same truncation,
--                        as `context_proposals` (0052), so the card can set them side by side
--   atr5_scaled          ATR(14, M5) at the window's last bar — the mean of 14 true ranges, SIG-A's (D-937)
--   atr1_scaled          ATR(14, M1) at the last M1 bar before 09:30 — PLAY-1's stop-buffer scale
--   m5_bars              how many M5 bars the window held (≥ 60)
--   computed_at_broker   the freeze, on the broker's wall clock as the indicator wrote it (`<day>T09:30:00`) — no
--                        offset: MetaTrader does not know one, and 0012 refuses the claim (`broker_time_has_no_offset`)
--   imported_at          when the journal read the file, his clock with its offset
--   source               'indicator' — the only writer today; a later one is a new value, never a reuse
--   card_id              the card «پرپ خودکار 09:30» made from it, in the same transaction; NULL for a file of an
--                        earlier broker day (facts only, no card), and SET NULL when he destroys the card from the bin
--                        — a soft delete keeps the link, so a restored card is still the prep card
--   confirmed_at         his press of «تأیید پرپ» — once; NULL until then. The day fact «پرپ انجام شد» is derived from
--                        it with the day's context call and its plans, and stored nowhere
--
-- **First file wins, frozen** (D-940): the UNIQUE below is the import's idempotency. A file read again — the indicator
-- rewrites the same bytes on every re-init — inserts nothing; a later file with other figures for the same day is
-- refused by the reader, never merged. Nothing updates a run but the card link (in its insert's transaction) and the
-- press, and nothing deletes one but the account's cascade.
--
-- ## 2. `prep_levels` — the run's levels, one row per kind
--
--   run_id        the run
--   kind          PDH · PDL (the previous broker day's high and low, his day end honoured) · OR-H · OR-L (01:00–09:30)
--                 · MM (a measured move, trend days only — shown as a target, never a plan button) · RN-ABOVE ·
--                 RN-BELOW (the round numbers either side of the 09:30 close — magnets, never a plan button). The file
--                 says `RN` with `above`/`below`; one kind each here keeps one row per kind (the primary key)
--   price_scaled  the level at the instrument's price scale, read from the file's digits, never through a float
--   touches_48h   touch clusters on M1 over the 48 hours before 09:30 — the four tradable kinds only
--
-- Neither table is in the account's delete counts: rows the indicator's files can give again (SIG-C's precedent, 0056).
-- Both go with the account (CASCADE), and both are in a backup.

CREATE TABLE prep_runs (
  id TEXT PRIMARY KEY
  CONSTRAINT prep_run_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
  CONSTRAINT prep_run_account_is_an_id
  CHECK ( typeof(account_id) = 'text' AND length(account_id) = 36 ),

  broker_day TEXT NOT NULL
  CONSTRAINT prep_run_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  symbol TEXT NOT NULL
  CONSTRAINT prep_run_symbol_is_a_symbol
  CHECK ( typeof(symbol) = 'text' AND length(symbol) BETWEEN 1 AND 32 ),

  label TEXT NOT NULL
  CONSTRAINT prep_run_label_is_known
  CHECK ( label IN ('UP', 'DOWN', 'RANGE') ),

  ratio_bp INTEGER NOT NULL
  CONSTRAINT prep_run_ratio_is_a_ratio
  CHECK ( typeof(ratio_bp) = 'integer' AND ratio_bp BETWEEN -10000 AND 10000 ),

  move_atr_hundredths INTEGER NOT NULL
  CONSTRAINT prep_run_move_is_a_multiple
  CHECK ( typeof(move_atr_hundredths) = 'integer' AND move_atr_hundredths >= 0 ),

  atr5_scaled INTEGER NOT NULL
  CONSTRAINT prep_run_atr5_is_a_price
  CHECK ( typeof(atr5_scaled) = 'integer' AND atr5_scaled > 0 ),

  atr1_scaled INTEGER NOT NULL
  CONSTRAINT prep_run_atr1_is_a_price
  CHECK ( typeof(atr1_scaled) = 'integer' AND atr1_scaled > 0 ),

  m5_bars INTEGER NOT NULL
  CONSTRAINT prep_run_bars_are_enough
  CHECK ( typeof(m5_bars) = 'integer' AND m5_bars >= 60 ),

  computed_at_broker TEXT NOT NULL
  CONSTRAINT prep_run_computed_at_is_broker_time
  CHECK ( computed_at_broker GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),

  imported_at TEXT NOT NULL
  CONSTRAINT prep_run_imported_at_is_an_instant
  CHECK ( unixepoch(imported_at) IS NOT NULL AND (imported_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR imported_at GLOB '*Z') ),

  source TEXT NOT NULL
  CONSTRAINT prep_run_source_is_known
  CHECK ( source IN ('indicator') ),

  card_id TEXT REFERENCES cards(id) ON DELETE SET NULL
  CONSTRAINT prep_run_card_is_an_id
  CHECK ( card_id IS NULL OR (typeof(card_id) = 'text' AND length(card_id) = 36) ),

  confirmed_at TEXT
  CONSTRAINT prep_run_confirmed_at_is_an_instant
  CHECK ( confirmed_at IS NULL OR (unixepoch(confirmed_at) IS NOT NULL AND (confirmed_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR confirmed_at GLOB '*Z')) ),

  CONSTRAINT prep_run_one_per_day
  UNIQUE (account_id, broker_day, symbol)
);

CREATE TABLE prep_levels (
  run_id TEXT NOT NULL REFERENCES prep_runs(id) ON DELETE CASCADE
  CONSTRAINT prep_level_run_is_an_id
  CHECK ( typeof(run_id) = 'text' AND length(run_id) = 36 ),

  kind TEXT NOT NULL
  CONSTRAINT prep_level_kind_is_known
  CHECK ( kind IN ('PDH', 'PDL', 'OR-H', 'OR-L', 'MM', 'RN-ABOVE', 'RN-BELOW') ),

  price_scaled INTEGER NOT NULL
  CONSTRAINT prep_level_price_is_a_price
  CHECK ( typeof(price_scaled) = 'integer' AND price_scaled > 0 ),

  touches_48h INTEGER
  CONSTRAINT prep_level_touches_are_a_count
  CHECK ( touches_48h IS NULL OR (typeof(touches_48h) = 'integer' AND touches_48h >= 0) ),

  CONSTRAINT prep_level_touches_on_tradable_kinds
  CHECK ( (kind IN ('PDH', 'PDL', 'OR-H', 'OR-L')) = (touches_48h IS NOT NULL) ),

  CONSTRAINT prep_level_one_per_kind
  PRIMARY KEY (run_id, kind)
);
