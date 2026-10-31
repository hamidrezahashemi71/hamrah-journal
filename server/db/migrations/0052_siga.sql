-- 0052 — the SP2L detector's shadow signals and the 09:30 context proposal (SIG-A core; the owner's brief and plan-mode
-- rulings of 2026-10-31, D-852…D-857).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. SIGNAL-1's measurement phase: before any alert may drive an order (SIG-B, blocked), ≥ 20 live signals over ≥ 2
-- weeks must be reconciled with the backtest (SIG-C). So the journal finds the signals itself, on MetaTrader's closed
-- M1 bars, by the reference rules (`shared/sp2l/`), and KEEPS them — shadow mode: written, never alerted, never a
-- weight, a gate or an order. And at 09:30 broker it proposes the day's context from the morning's M5 bars; his own
-- CTX-1 call stays the only context in force.
--
-- WHAT CHANGES, AND NOTHING ELSE. Two new tables. No table is rebuilt, no row is deleted, no value a journal holds is
-- changed. Applied to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- Both are machine-written readings of the market, as `alert_events` is: each goes with its account (ON DELETE CASCADE)
-- and, like `alert_events` (D-351), is not one of the counts the account's delete confirmation names — he wrote none of
-- it. Both are in a backup (`server/backup/`): a reading of a moment cannot be read again.
--
-- ## 1. `context_proposals` — one per account per broker day, never changed
--
--   broker_day           the broker day it proposes the context of (the day `day_contexts.day` names)
--   symbol               the instrument whose M5 bars it read
--   label                UP «ترند صعودی» · DOWN «ترند نزولی» · RANGE «رنج» · UNKNOWN «نامعلوم» — fewer than 60 M5 bars
--                        in [01:00, 09:30): nothing proposed
--   ratio_bp             (close − open) / (high − low) of the window, in ten-thousandths, truncated toward zero
--   move_atr_hundredths  |close − open| / ATR(14, M5), in hundredths, truncated — both NULL exactly when UNKNOWN; the
--                        truncation keeps them on the label's side of each threshold (`shared/sp2l/context-proposal.ts`)
--   m5_bars              how many M5 bars the window held
--   computed_at          when it was worked out — from 09:30 broker; later only when the bars came later

CREATE TABLE context_proposals (
  id TEXT PRIMARY KEY
  CONSTRAINT context_proposal_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  broker_day TEXT NOT NULL
  CONSTRAINT context_proposal_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  symbol TEXT NOT NULL
  CONSTRAINT context_proposal_symbol_is_a_symbol
  CHECK ( typeof(symbol) = 'text' AND length(symbol) BETWEEN 1 AND 32 ),

  label TEXT NOT NULL
  CONSTRAINT context_proposal_label_is_known
  CHECK ( label IN ('UP', 'DOWN', 'RANGE', 'UNKNOWN') ),

  ratio_bp INTEGER
  CONSTRAINT context_proposal_ratio_is_a_ratio
  CHECK ( ratio_bp IS NULL OR (typeof(ratio_bp) = 'integer' AND ratio_bp BETWEEN -10000 AND 10000) ),

  move_atr_hundredths INTEGER
  CONSTRAINT context_proposal_move_is_a_multiple
  CHECK ( move_atr_hundredths IS NULL OR (typeof(move_atr_hundredths) = 'integer' AND move_atr_hundredths >= 0) ),

  m5_bars INTEGER NOT NULL
  CONSTRAINT context_proposal_bars_is_a_count
  CHECK ( typeof(m5_bars) = 'integer' AND m5_bars >= 0 ),

  computed_at TEXT NOT NULL
  CONSTRAINT context_proposal_computed_at_is_an_instant
  CHECK ( unixepoch(computed_at) IS NOT NULL AND (computed_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR computed_at GLOB '*Z') ),

  CONSTRAINT context_proposal_figures_go_with_a_label
  CHECK ( (label = 'UNKNOWN') = (ratio_bp IS NULL) AND (ratio_bp IS NULL) = (move_atr_hundredths IS NULL) ),

  CONSTRAINT context_proposal_one_per_day
  UNIQUE (account_id, broker_day)
);

-- ## 2. `signals` — every SP2L hit, append-only
--
-- One row per hit, never updated or deleted by SIG-A (the repository has an insert and nothing else); a second look at
-- the same bars finds the same hit and writes nothing (UNIQUE below). SIG-B will move `status` on; SIG-A writes SHADOW.
--
--   signal_time          the signal bar's opening minute, BROKER clock (seconds as if that wall clock were UTC) — the
--                        reference's `signal_t`, and with account and symbol the signal's identity
--   broker_day           its broker day — the calendar day of signal_time, held by a CHECK (`IS`, so a minute past
--                        SQLite's calendar, where `date()` is NULL, is refused rather than passed)
--   side                 LONG · SHORT
--   e1_scaled            the limit entry: the key bar's low (LONG) / high (SHORT)
--   sl_scaled            the pre-signal bar's low − ATR (LONG) / high + ATR, rounded outward to the tick
--   tp_scaled            E1 ± 2R, nearest tick
--   atr_scaled           ATR(14, M1), true range, nearest tick — for reading; the SL is worked from the exact mean
--   price_scale          the scale every price above is at (the bars' answer, equal to the instrument's)
--   broker_offset_minutes  the broker's offset from UTC when it was found: signal_time − offset × 60 is the instant
--   context_in_force     his CTX-1 call in force when the signal completed (the key bar's close): UP · DOWN · RANGE, or
--                        NONE when he had made none. On a trend day only with-direction hits are kept (SIG-A §2)
--   news_blocked         1: a high-impact release on one of the instrument's currencies within ±15 min of completion;
--                        0: none; NULL: the recorder's calendar could not be read — unknown, never "no news"
--   status               SHADOW · ALERTED · MISSED · TAKEN — SIG-A writes SHADOW only
--   detected_at          when the journal found it — minutes after the key bar's close when it caught up a missed minute

CREATE TABLE signals (
  id TEXT PRIMARY KEY
  CONSTRAINT signal_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  symbol TEXT NOT NULL
  CONSTRAINT signal_symbol_is_a_symbol
  CHECK ( typeof(symbol) = 'text' AND length(symbol) BETWEEN 1 AND 32 ),

  signal_time INTEGER NOT NULL
  CONSTRAINT signal_time_is_a_minute
  CHECK ( typeof(signal_time) = 'integer' AND signal_time > 0 AND signal_time % 60 = 0 ),

  broker_day TEXT NOT NULL
  CONSTRAINT signal_day_is_its_minutes_day
  CHECK ( broker_day IS date(signal_time, 'unixepoch') ),

  side TEXT NOT NULL
  CONSTRAINT signal_side_is_known
  CHECK ( side IN ('LONG', 'SHORT') ),

  e1_scaled INTEGER NOT NULL
  CONSTRAINT signal_e1_is_a_price
  CHECK ( typeof(e1_scaled) = 'integer' AND e1_scaled > 0 ),

  sl_scaled INTEGER NOT NULL
  CONSTRAINT signal_sl_is_a_price
  CHECK ( typeof(sl_scaled) = 'integer' AND sl_scaled > 0 ),

  tp_scaled INTEGER NOT NULL
  CONSTRAINT signal_tp_is_a_price
  CHECK ( typeof(tp_scaled) = 'integer' AND tp_scaled > 0 ),

  atr_scaled INTEGER NOT NULL
  CONSTRAINT signal_atr_is_a_distance
  CHECK ( typeof(atr_scaled) = 'integer' AND atr_scaled >= 0 ),

  price_scale INTEGER NOT NULL
  CONSTRAINT signal_scale_is_a_power_of_ten
  CHECK ( price_scale IN (1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000) ),

  broker_offset_minutes INTEGER NOT NULL
  CONSTRAINT signal_offset_is_a_quarter_hour
  CHECK ( typeof(broker_offset_minutes) = 'integer' AND broker_offset_minutes % 15 = 0 AND broker_offset_minutes BETWEEN -840 AND 840 ),

  context_in_force TEXT NOT NULL
  CONSTRAINT signal_context_is_known
  CHECK ( context_in_force IN ('UP', 'DOWN', 'RANGE', 'NONE') ),

  news_blocked INTEGER
  CONSTRAINT signal_news_is_a_flag
  CHECK ( news_blocked IS NULL OR (typeof(news_blocked) = 'integer' AND news_blocked IN (0, 1)) ),

  status TEXT NOT NULL DEFAULT 'SHADOW'
  CONSTRAINT signal_status_is_known
  CHECK ( status IN ('SHADOW', 'ALERTED', 'MISSED', 'TAKEN') ),

  detected_at TEXT NOT NULL
  CONSTRAINT signal_detected_at_is_an_instant
  CHECK ( unixepoch(detected_at) IS NOT NULL AND (detected_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR detected_at GLOB '*Z') ),

  CONSTRAINT signal_levels_are_on_their_sides
  CHECK ( (side = 'LONG' AND sl_scaled < e1_scaled AND e1_scaled < tp_scaled)
       OR (side = 'SHORT' AND tp_scaled < e1_scaled AND e1_scaled < sl_scaled) ),

  CONSTRAINT signal_with_the_trend_on_a_trend_day
  CHECK ( NOT (context_in_force = 'UP' AND side = 'SHORT') AND NOT (context_in_force = 'DOWN' AND side = 'LONG') ),

  CONSTRAINT signal_once
  UNIQUE (account_id, symbol, signal_time)
);

CREATE INDEX idx_signals_day ON signals(account_id, broker_day, signal_time);
