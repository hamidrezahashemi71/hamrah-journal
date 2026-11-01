-- 0054 — a breakout snapshot on every #plan and #trade, frozen once, and a symbol on #analysis (BRK-1; the owner's brief
-- of 2026-10-28 with its AMENDMENTS A and B, and his plan-mode rulings of 2026-11-01, D-867…).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. The journal cannot say which of his trades were breakouts, and his own read of himself is untestable. So at the
-- moment a #plan is saved and a #trade recorded the journal now measures the breakout context from closed bars, the
-- calendar and the clock — the level in play, its touches, compression, overlap, how price came to it, the signal bar,
-- the room to the next swing, the session, the news — and keeps it ONCE, never recomputed: BRK-2 stamps what followed,
-- BRK-3 reads both, over taken and untaken plans alike. He types nothing; what cannot be derived stays NULL.
-- And an #analysis now names its symbol when the journal can know it, so a new #plan links to the analysis it came from.
--
-- WHAT CHANGES, AND NOTHING ELSE. One new table; one column added to `cards`. No table is rebuilt, no row is deleted. A
-- card from before 0054 has no snapshot — it is never back-filled — and every existing #analysis reads NULL, except the
-- ones saved straight from one of Claude's answers that names a symbol: this migration's one TypeScript step
-- (`server/db/post-steps.ts`, the same transaction) writes that answer's symbol onto them — nothing else. Applied to his
-- journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- ## 1. `breakout_snapshots` — one row per #plan / #trade, written PENDING with the card, filled once
--
--   card_id                  the card, and the row's identity: one snapshot per card
--   as_of                    the moment it describes: a plan's save (a MetaTrader order's own instant for a plan made from
--                            one), a trade's entry — MetaTrader's own stamp, set with the fill for a trade he typed
--   price_scale              the scale the prices below were read at — set with the figures
--   auto_analysis_card_id    the #analysis the journal linked by itself when the plan was saved — the record behind the
--                            card's «خودکار» line; his undo unlinks the card and leaves this as it was
--   brk_level_scaled         the level in play, and where it came from: PLAN_ENTRY · SWING · MAP · NONE
--   brk_level_source
--   brk_touch_count          visits to the level's ± ¼ ATR band in the last 120 M5 bars
--   brk_compression_bp       mean range of the last 6 M5 bars ÷ ATR(14, M5), basis points (6000 = 0.60)
--   brk_overlap_bp           mean body overlap of the last 6 M5 bars, basis points
--   brk_approach             SPIKE · CHANNEL · NONE (SP2L's own signal-bar tests; else the 6 bars' drift)
--   brk_bar_body_bp          the signal bar's body ÷ its range, signed by the card's side
--   brk_bar_size_bp          the signal bar's range ÷ ATR
--   brk_room_r_hundredths    entry → the nearest opposing swing, in R of the card's own stop
--   brk_session              ASIA · LONDON_OPEN · LONDON · NY_OPEN · NY · OTHER, broker clock
--   brk_news_minutes         signed minutes to (−) or from (+) the nearest high-impact release of its currencies
--   brk_atr_scaled           ATR(14, M5), true range, to the nearest tick
--   brk_computed_at          when the pass filled it — NULL while it is pending, and then nothing else is set
--   brk_outcome …            BRK-2's four: its follow-through verdict, when, the hypothetical MFE in R, ATR at the stamp.
--                            Carried now so the track costs one migration; nothing writes them before BRK-2.
--
-- Every figure is a ratio, a count, a multiple of ATR or a minute — never a price-unit threshold (R3) — and every bar it
-- reads had closed by the moment (R4): a plan's moment is the journal's clock placed on the broker's by the stored
-- offset, whose residual (measured under 2 s) is named in D-872; a trade's is MetaTrader's own stamp. Machine-written, as `signals`: it goes with its card and its account (CASCADE) and
-- is none of the counts the account's delete confirmation names (D-351); a card's delete is a mark (D-218), so the row
-- stays for its restore. In a backup (`server/backup/`). No trigger (0029: a trigger naming `cards` breaks a later
-- rebuild of it): the repository writes a row once and fills it once, and `server/breakouts/frozen.test.ts` holds that
-- no file in `server/` updates or deletes it any other way.

CREATE TABLE breakout_snapshots (
  card_id TEXT PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE
  CONSTRAINT breakout_card_is_an_id
  CHECK ( typeof(card_id) = 'text' AND length(card_id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  as_of TEXT NOT NULL
  CONSTRAINT breakout_as_of_is_an_instant
  CHECK ( unixepoch(as_of) IS NOT NULL AND (as_of GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR as_of GLOB '*Z') ),

  price_scale INTEGER
  CONSTRAINT breakout_scale_is_a_power_of_ten
  CHECK ( price_scale IS NULL OR price_scale IN (1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000) ),

  auto_analysis_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL
  CONSTRAINT breakout_auto_link_is_another_card
  CHECK ( auto_analysis_card_id IS NULL OR (typeof(auto_analysis_card_id) = 'text' AND auto_analysis_card_id <> card_id) ),

  brk_level_scaled INTEGER
  CONSTRAINT breakout_level_is_a_price
  CHECK ( brk_level_scaled IS NULL OR (typeof(brk_level_scaled) = 'integer' AND brk_level_scaled > 0) ),

  brk_level_source TEXT
  CONSTRAINT breakout_level_source_is_known
  CHECK ( brk_level_source IS NULL OR brk_level_source IN ('PLAN_ENTRY', 'SWING', 'MAP', 'NONE') ),

  brk_touch_count INTEGER
  CONSTRAINT breakout_touches_are_a_count
  CHECK ( brk_touch_count IS NULL OR (typeof(brk_touch_count) = 'integer' AND brk_touch_count >= 0) ),

  brk_compression_bp INTEGER
  CONSTRAINT breakout_compression_is_a_ratio
  CHECK ( brk_compression_bp IS NULL OR (typeof(brk_compression_bp) = 'integer' AND brk_compression_bp >= 0) ),

  brk_overlap_bp INTEGER
  CONSTRAINT breakout_overlap_is_a_share
  CHECK ( brk_overlap_bp IS NULL OR (typeof(brk_overlap_bp) = 'integer' AND brk_overlap_bp BETWEEN 0 AND 10000) ),

  brk_approach TEXT
  CONSTRAINT breakout_approach_is_known
  CHECK ( brk_approach IS NULL OR brk_approach IN ('SPIKE', 'CHANNEL', 'NONE') ),

  brk_bar_body_bp INTEGER
  CONSTRAINT breakout_body_is_a_signed_share
  CHECK ( brk_bar_body_bp IS NULL OR (typeof(brk_bar_body_bp) = 'integer' AND brk_bar_body_bp BETWEEN -10000 AND 10000) ),

  brk_bar_size_bp INTEGER
  CONSTRAINT breakout_size_is_a_ratio
  CHECK ( brk_bar_size_bp IS NULL OR (typeof(brk_bar_size_bp) = 'integer' AND brk_bar_size_bp >= 0) ),

  brk_room_r_hundredths INTEGER
  CONSTRAINT breakout_room_is_a_ratio
  CHECK ( brk_room_r_hundredths IS NULL OR (typeof(brk_room_r_hundredths) = 'integer' AND brk_room_r_hundredths >= 0) ),

  brk_session TEXT
  CONSTRAINT breakout_session_is_known
  CHECK ( brk_session IS NULL OR brk_session IN ('ASIA', 'LONDON_OPEN', 'LONDON', 'NY_OPEN', 'NY', 'OTHER') ),

  brk_news_minutes INTEGER
  CONSTRAINT breakout_news_is_whole_minutes
  CHECK ( brk_news_minutes IS NULL OR typeof(brk_news_minutes) = 'integer' ),

  brk_atr_scaled INTEGER
  CONSTRAINT breakout_atr_is_a_price
  CHECK ( brk_atr_scaled IS NULL OR (typeof(brk_atr_scaled) = 'integer' AND brk_atr_scaled > 0) ),

  brk_computed_at TEXT
  CONSTRAINT breakout_computed_at_is_an_instant
  CHECK ( brk_computed_at IS NULL OR (unixepoch(brk_computed_at) IS NOT NULL AND (brk_computed_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR brk_computed_at GLOB '*Z')) ),

  brk_outcome TEXT
  CONSTRAINT breakout_outcome_is_known
  CHECK ( brk_outcome IS NULL OR brk_outcome IN ('NO_TRIGGER', 'FAILED', 'FOLLOWED', 'STOPPED') ),

  brk_outcome_at TEXT
  CONSTRAINT breakout_outcome_at_is_an_instant
  CHECK ( brk_outcome_at IS NULL OR (unixepoch(brk_outcome_at) IS NOT NULL AND (brk_outcome_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR brk_outcome_at GLOB '*Z')) ),

  brk_mfe_r_hundredths INTEGER
  CONSTRAINT breakout_mfe_is_whole_hundredths
  CHECK ( brk_mfe_r_hundredths IS NULL OR typeof(brk_mfe_r_hundredths) = 'integer' ),

  brk_atr_at_stamp_scaled INTEGER
  CONSTRAINT breakout_atr_at_stamp_is_a_price
  CHECK ( brk_atr_at_stamp_scaled IS NULL OR (typeof(brk_atr_at_stamp_scaled) = 'integer' AND brk_atr_at_stamp_scaled > 0) ),

  -- A pending snapshot holds nothing but its moment and the link the journal made: the pass fills the rest at once.
  CONSTRAINT breakout_pending_holds_nothing
  CHECK ( brk_computed_at IS NOT NULL
       OR ( price_scale IS NULL AND brk_level_scaled IS NULL AND brk_level_source IS NULL AND brk_touch_count IS NULL
            AND brk_compression_bp IS NULL AND brk_overlap_bp IS NULL AND brk_approach IS NULL AND brk_bar_body_bp IS NULL
            AND brk_bar_size_bp IS NULL AND brk_room_r_hundredths IS NULL AND brk_session IS NULL
            AND brk_news_minutes IS NULL AND brk_atr_scaled IS NULL ) ),

  CONSTRAINT breakout_level_goes_with_its_source
  CHECK ( (brk_level_scaled IS NOT NULL) = (brk_level_source IS NOT NULL AND brk_level_source <> 'NONE') ),

  CONSTRAINT breakout_touches_are_at_a_level
  CHECK ( brk_touch_count IS NULL OR brk_level_scaled IS NOT NULL ),

  CONSTRAINT breakout_prices_have_their_scale
  CHECK ( (brk_level_scaled IS NULL AND brk_atr_scaled IS NULL) OR price_scale IS NOT NULL ),

  CONSTRAINT breakout_outcome_goes_with_its_instant
  CHECK ( (brk_outcome IS NULL) = (brk_outcome_at IS NULL) )
);

CREATE INDEX idx_breakout_snapshots_pending ON breakout_snapshots(account_id, brk_computed_at);

-- ## 2. `cards.analysis_symbol` — the symbol an #analysis is about, when the journal can know it (the owner's ruling)
--
-- Filled, never asked: from Claude's answer when it names one, else the account's one symbol among that day's #plan and
-- #trade cards, else NULL — and his to change on the card. NULL counts as "the same symbol" when a new #plan looks for
-- the analysis it came from. Not `cards.symbol`: that column's rule is a table CHECK, and widening it would mean
-- rebuilding `cards` on his journal. No reference to `instruments`: an analysis may be about a symbol this account does
-- not trade. The shape of 0051 (`sqlite-add-column-check.integration.test.ts` holds a CHECK naming `kind` here).

ALTER TABLE cards ADD COLUMN analysis_symbol TEXT DEFAULT NULL
  CONSTRAINT analysis_symbol_only_on_an_analysis
  CHECK ( analysis_symbol IS NULL OR kind = 'ANALYSIS' )
  CONSTRAINT analysis_symbol_is_a_symbol
  CHECK ( analysis_symbol IS NULL OR (typeof(analysis_symbol) = 'text' AND length(analysis_symbol) BETWEEN 3 AND 12 AND analysis_symbol NOT GLOB '*[^A-Z0-9]*') );
