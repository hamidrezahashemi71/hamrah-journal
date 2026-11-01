-- 0056 — edge health and the live-vs-backtest reconciliation (SIG-C; the owner's brief of 2026-11-02 and his plan-mode
-- rulings R1–R4, D-886 …).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. SIG-B is blocked (the third backtest period failed), so before any risk is scaled the owner needs two figures, both
-- computed by the journal itself, every week, with nothing tuned: (1) how the declared candidate — `pyramid_run.py`'s
-- TREND + SP2L + pyramid, folder `pyr_rr2.0_max2` — did over the last 60 broker days of MetaTrader's own bars, and (2) for
-- each SP2L signal he actually took, what he got against what the backtest's walk got on the same bars: the execution
-- cost. Shadow signals only (SIG-A, 0052) — no signal has ever been alerted.
--
-- WHAT CHANGES, AND NOTHING ELSE. Two new tables. No table is rebuilt, no row is deleted, no value a journal holds is
-- changed. Applied to a journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- Both are machine-written and insert-only, as `signals` is (D-863): each goes with its account (ON DELETE CASCADE), and
-- neither is one of the counts the account's delete confirmation names. Both are in a backup (`server/backup/`): a week's
-- reading of 60 days cannot be read again once MetaTrader's history has moved past it.
--
-- ## 1. `edge_health` — one week's run of the declared candidate
--
--   symbol              the account's SP2L series (the newest 09:30 proposal's symbol)
--   period_from/_to     the first and last broker day of the window: the 60 newest days with bars before the run's
--                       broker Saturday, proved whole by a 61st (`shared/edge-health/window.ts`)
--   days, trend_days    the window's days, and those the 09:30 proposal called UP or DOWN
--   trades              trades the candidate took
--   sum_r_hundredths    Σ R, each R = net ÷ 1 % of its day's opening balance, hundredths
--   net_minor           Σ net, the account's minor units — the dollars beside R (RESEARCH_RULES R5)
--   start_balance_minor the candidate's start, 10 000.00 (`pyramid_run.py`'s `start_balance`)
--   max_dd_bp           the reference's close-to-close max drawdown, basis points, truncated
--   max_dd_minor        that fall in money (R5)
--   by_hour             `[{hour, trades, sum_r_hundredths, net_minor}]` by the signal bar's broker hour, ascending — JSON
--                       (scope-warden's cut of a child table: it is read and shown whole, never queried by hour)
--   price_scale         the instrument's scale when it ran
--   computed_at         when the journal computed it
--
-- The candidate is the code's one declared constant (`SIGNAL1_PYRAMID`, R1): a parameter change is an owner's ruling with
-- a new backtest folder, and then a migration of its own.

CREATE TABLE edge_health (
  id TEXT PRIMARY KEY
  CONSTRAINT edge_health_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  symbol TEXT NOT NULL
  CONSTRAINT edge_health_symbol_is_a_symbol
  CHECK ( typeof(symbol) = 'text' AND length(symbol) BETWEEN 1 AND 32 ),

  period_from TEXT NOT NULL
  CONSTRAINT edge_health_from_is_a_day
  CHECK ( period_from IS date(period_from) ),

  period_to TEXT NOT NULL
  CONSTRAINT edge_health_to_is_a_day
  CHECK ( period_to IS date(period_to) ),

  days INTEGER NOT NULL
  CONSTRAINT edge_health_days_is_a_count
  CHECK ( typeof(days) = 'integer' AND days > 0 ),

  trend_days INTEGER NOT NULL
  CONSTRAINT edge_health_trend_days_is_a_count
  CHECK ( typeof(trend_days) = 'integer' AND trend_days >= 0 AND trend_days <= days ),

  trades INTEGER NOT NULL
  CONSTRAINT edge_health_trades_is_a_count
  CHECK ( typeof(trades) = 'integer' AND trades >= 0 ),

  sum_r_hundredths INTEGER NOT NULL
  CONSTRAINT edge_health_r_is_whole
  CHECK ( typeof(sum_r_hundredths) = 'integer' ),

  net_minor INTEGER NOT NULL
  CONSTRAINT edge_health_net_is_money
  CHECK ( typeof(net_minor) = 'integer' ),

  start_balance_minor INTEGER NOT NULL
  CONSTRAINT edge_health_start_is_money
  CHECK ( typeof(start_balance_minor) = 'integer' AND start_balance_minor > 0 ),

  max_dd_bp INTEGER NOT NULL
  CONSTRAINT edge_health_dd_is_a_share
  CHECK ( typeof(max_dd_bp) = 'integer' AND max_dd_bp BETWEEN 0 AND 10000 ),

  max_dd_minor INTEGER NOT NULL
  CONSTRAINT edge_health_dd_is_money
  CHECK ( typeof(max_dd_minor) = 'integer' AND max_dd_minor >= 0 ),

  by_hour TEXT NOT NULL
  CONSTRAINT edge_health_by_hour_is_a_list
  CHECK ( json_valid(by_hour) AND json_type(by_hour) = 'array' ),

  price_scale INTEGER NOT NULL
  CONSTRAINT edge_health_scale_is_a_power_of_ten
  CHECK ( price_scale IN (1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000) ),

  computed_at TEXT NOT NULL
  CONSTRAINT edge_health_computed_at_is_an_instant
  CHECK ( unixepoch(computed_at) IS NOT NULL AND (computed_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR computed_at GLOB '*Z') ),

  CONSTRAINT edge_health_period_runs_forward
  CHECK ( period_from <= period_to ),

  -- A run that took nothing has nothing to sum, and no drawdown.
  CONSTRAINT edge_health_no_trade_no_figures
  CHECK ( trades > 0 OR (sum_r_hundredths = 0 AND net_minor = 0 AND max_dd_bp = 0 AND max_dd_minor = 0 AND json_array_length(by_hour) = 0) ),

  -- One row a week: a second look, or a Monday catch-up of the same week, writes nothing (the brief's idempotency).
  UNIQUE (account_id, symbol, period_to)
);

-- ## 2. `signal_reconciliations` — one taken shadow signal, its backtest beside his trade
--
-- Matched by the owner's ruling R2: his #trade on the signal's account, symbol and side whose MetaTrader entry falls in the
-- signal's own E1 window (`shared/edge-health/match.ts`). Written once his trade is closed, never changed. The gap is on
-- the SIGNAL's 1R, leg 1 (R3, `shared/edge-health/gap.ts` — its only author); the CHECKs hold `gap = real − bt` again.
--
--   bt_outcome          the backtest walk's leg 1: TARGET · STOP · BE · TIME, or UNFILLED (its limit never filled)
--   bt_fill_*/bt_exit_* the walk's fill (E1, the fill bar's minute) and leg-1 exit (price, the exit bar's minute) —
--                       NULL exactly when UNFILLED
--   real_fill_*/exit_*  his fill and average exit, from the day sync (the opening deal's broker time, the last close's)
--   volume_lots_hundredths  his volume, at which the backtest's money is priced (R5)
--   *_r_hundredths      hundredths of the signal's 1R; *_minor the account's minor units

CREATE TABLE signal_reconciliations (
  signal_id TEXT PRIMARY KEY REFERENCES signals(id) ON DELETE CASCADE,

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  trade_card_id TEXT NOT NULL UNIQUE REFERENCES cards(id) ON DELETE CASCADE,

  price_scale INTEGER NOT NULL
  CONSTRAINT reconciliation_scale_is_a_power_of_ten
  CHECK ( price_scale IN (1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000) ),

  bt_outcome TEXT NOT NULL
  CONSTRAINT reconciliation_bt_outcome_is_known
  CHECK ( bt_outcome IN ('TARGET', 'STOP', 'BE', 'TIME', 'UNFILLED') ),

  bt_fill_time INTEGER CONSTRAINT reconciliation_bt_fill_is_a_minute CHECK ( bt_fill_time IS NULL OR (typeof(bt_fill_time) = 'integer' AND bt_fill_time > 0 AND bt_fill_time % 60 = 0) ),
  bt_fill_scaled INTEGER CONSTRAINT reconciliation_bt_fill_is_a_price CHECK ( bt_fill_scaled IS NULL OR (typeof(bt_fill_scaled) = 'integer' AND bt_fill_scaled > 0) ),
  bt_exit_time INTEGER CONSTRAINT reconciliation_bt_exit_is_a_minute CHECK ( bt_exit_time IS NULL OR (typeof(bt_exit_time) = 'integer' AND bt_exit_time > 0 AND bt_exit_time % 60 = 0) ),
  bt_exit_scaled INTEGER CONSTRAINT reconciliation_bt_exit_is_a_price CHECK ( bt_exit_scaled IS NULL OR (typeof(bt_exit_scaled) = 'integer' AND bt_exit_scaled > 0) ),

  real_fill_time INTEGER NOT NULL CONSTRAINT reconciliation_real_fill_is_a_time CHECK ( typeof(real_fill_time) = 'integer' AND real_fill_time > 0 ),
  real_fill_scaled INTEGER NOT NULL CONSTRAINT reconciliation_real_fill_is_a_price CHECK ( typeof(real_fill_scaled) = 'integer' AND real_fill_scaled > 0 ),
  real_exit_time INTEGER NOT NULL CONSTRAINT reconciliation_real_exit_is_a_time CHECK ( typeof(real_exit_time) = 'integer' AND real_exit_time > 0 ),
  real_exit_scaled INTEGER NOT NULL CONSTRAINT reconciliation_real_exit_is_a_price CHECK ( typeof(real_exit_scaled) = 'integer' AND real_exit_scaled > 0 ),

  volume_lots_hundredths INTEGER NOT NULL
  CONSTRAINT reconciliation_volume_is_a_volume
  CHECK ( typeof(volume_lots_hundredths) = 'integer' AND volume_lots_hundredths > 0 ),

  real_r_hundredths INTEGER NOT NULL CONSTRAINT reconciliation_real_r_is_whole CHECK ( typeof(real_r_hundredths) = 'integer' ),
  bt_r_hundredths INTEGER NOT NULL CONSTRAINT reconciliation_bt_r_is_whole CHECK ( typeof(bt_r_hundredths) = 'integer' ),
  gap_r_hundredths INTEGER NOT NULL CONSTRAINT reconciliation_gap_r_is_whole CHECK ( typeof(gap_r_hundredths) = 'integer' ),

  real_net_minor INTEGER NOT NULL CONSTRAINT reconciliation_real_net_is_money CHECK ( typeof(real_net_minor) = 'integer' ),
  bt_net_minor INTEGER NOT NULL CONSTRAINT reconciliation_bt_net_is_money CHECK ( typeof(bt_net_minor) = 'integer' ),
  gap_minor INTEGER NOT NULL CONSTRAINT reconciliation_gap_is_money CHECK ( typeof(gap_minor) = 'integer' ),

  reconciled_at TEXT NOT NULL
  CONSTRAINT reconciliation_reconciled_at_is_an_instant
  CHECK ( unixepoch(reconciled_at) IS NOT NULL AND (reconciled_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR reconciled_at GLOB '*Z') ),

  -- The gap is his figure less the backtest's, in R and in money — `gap.ts` computes it, and the table holds it.
  CONSTRAINT reconciliation_gap_is_real_less_bt
  CHECK ( gap_r_hundredths = real_r_hundredths - bt_r_hundredths AND gap_minor = real_net_minor - bt_net_minor ),

  -- An unfilled backtest has no fill, no exit and no figures; a filled one has all four, its exit at or after its fill.
  CONSTRAINT reconciliation_bt_figures_go_with_a_fill
  CHECK ( (bt_outcome = 'UNFILLED') = (bt_fill_time IS NULL)
      AND (bt_outcome = 'UNFILLED') = (bt_fill_scaled IS NULL)
      AND (bt_outcome = 'UNFILLED') = (bt_exit_time IS NULL)
      AND (bt_outcome = 'UNFILLED') = (bt_exit_scaled IS NULL)
      AND (bt_outcome <> 'UNFILLED' OR (bt_r_hundredths = 0 AND bt_net_minor = 0))
      AND (bt_exit_time IS NULL OR bt_exit_time >= bt_fill_time) ),

  CONSTRAINT reconciliation_real_exit_follows_its_fill
  CHECK ( real_exit_time >= real_fill_time )
);

CREATE INDEX idx_signal_reconciliations_account ON signal_reconciliations(account_id);
