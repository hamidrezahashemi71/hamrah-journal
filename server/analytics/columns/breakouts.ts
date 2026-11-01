import { ACTOR, UNIT, type ColumnDoc } from './column.ts'

const BRK1 = 'BRK-1: written pending with the #plan (at its save) or the #trade (at its entry), filled once by the pass, frozen, never recomputed'
const BRK2 = 'BRK-2: stamped once, after the #plan\'s broker day is over and its bars final, frozen; from the plan as first saved (entry, stop, side), whatever became of it (withdrawn, swept, missed or taken)'
const UNSTAMPED = 'not stamped yet (the broker day not over, MetaTrader not yet printed past its end, or another login); a #trade (never stamped); or a plan with no entry, stop or side, or a stop not on its side (no R: never stamped)'
const UNKNOWN = 'not known — a missing bar window, an unpriced symbol, or the snapshot still pending; never a default'
const R4_SOURCE = 'completed M5 bars only, built from M1 that MetaTrader had printed past: a bar labelled T on timeframe N is used from T + N (R4)'
const ATR = 'ATR(14, M5), the TRUE range (SIG-A\'s `trueRangeSum`)'

/**
 * `v_breakouts` — BRK-1's snapshot of every live #plan and #trade (0054, D-867…D-872), and BRK-2's outcome in the same
 * row. The shape was the contract from ANALYTICS-1; a reader written before reads it unchanged, and `as_of` is added last
 * (C6). Every threshold is a ratio or an ATR multiple, never a price-unit constant (R3); every input is from completed
 * bars (R4). The definitions are D-867/D-868's — BRK-STUDY-1 computes the same ones over history.
 */
export const BREAKOUT_COLUMNS: readonly ColumnDoc[] = [
  { name: 'card_id', unit: UNIT.id, source: 'cards.id of the #plan or #trade', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'account_id', unit: UNIT.id, source: 'cards.account_id', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'mode', unit: UNIT.mode, source: 'accounts.account_type (SIM-D3)', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'journal_day', unit: UNIT.day, source: 'cards.day', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'kind', unit: 'card kind id, as cards.kind holds it', source: 'cards.kind', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'brk_level', unit: UNIT.price, source: `${BRK1}: the barrier in play — a plan's entry, a recorded trade's plan entry, or the M5 swing within 0.25 × ATR of an unplanned trade's entry`, origin: 'frozen', nullMeans: `${UNKNOWN}; or no level (brk_level_source NONE)` },
  { name: 'brk_level_source', unit: 'PLAN_ENTRY, SWING, MAP or NONE (MAP is never written while MAP is parked)', source: `${BRK1}; each card as first saved (its revision 0)`, origin: 'frozen', nullMeans: UNKNOWN },
  { name: 'brk_touch_count', unit: UNIT.count, source: `${BRK1}: visits to the level ± 0.25 × ${ATR} in the last 120 M5 bars — a run of bars in the band counts once; a multiple of ATR, not a price constant; ${R4_SOURCE}`, origin: 'frozen', nullMeans: `${UNKNOWN}; or no level, or fewer than 120 bars`, rule: 'R3' },
  { name: 'brk_compression_bp', unit: 'basis points of ATR (6000 = 0.60)', source: `${BRK1}: mean range of the last 6 M5 bars ÷ ${ATR} — a ratio (R3); ${R4_SOURCE}`, origin: 'frozen', nullMeans: UNKNOWN, rule: 'R3' },
  { name: 'brk_overlap_bp', unit: 'basis points', source: `${BRK1}: the mean, over the 5 consecutive pairs of the last 6 M5 bars, of the body length the two share ÷ the smaller body (a doji: whole inside the other body, else none) — a ratio (R3); ${R4_SOURCE}`, origin: 'frozen', nullMeans: UNKNOWN, rule: 'R3' },
  { name: 'brk_approach', unit: 'SPIKE, CHANNEL or NONE', source: `${BRK1}: SPIKE = the signal bar passes SP2L's own signal-bar tests in the card's direction (range ≥ 1.5 × the mean of the 10 bars before, body ≥ 60 % toward); CHANNEL = else the last 6 M5 bars drifted toward; NONE = neither; ${R4_SOURCE}`, origin: 'frozen', nullMeans: UNKNOWN, rule: 'R4' },
  { name: 'brk_bar_body_bp', unit: 'basis points of the bar\'s range, signed: + closed in the card\'s direction', source: `${BRK1}: signal bar (the last M5 bar closed by the moment) body ÷ its range — a ratio (R3); ${R4_SOURCE}`, origin: 'frozen', nullMeans: `${UNKNOWN}; or a bar with no range`, rule: 'R3' },
  { name: 'brk_bar_size_bp', unit: 'basis points of ATR', source: `${BRK1}: signal bar range ÷ ${ATR} — a ratio (R3); ${R4_SOURCE}`, origin: 'frozen', nullMeans: UNKNOWN, rule: 'R3' },
  { name: 'brk_room_r', unit: UNIT.r, source: `${BRK1}: entry to the nearest opposing M5 swing beyond it in the last 120 bars, in R of the card's own stop — a ratio (R3)`, origin: 'frozen', nullMeans: `${UNKNOWN}; or no stop, or no opposing swing in the window`, rule: 'R3' },
  { name: 'brk_session', unit: 'LONDON_OPEN, LONDON, NY_OPEN, NY, ASIA or OTHER', source: `${BRK1}: by the broker's clock — ASIA 03:00–10:00, LONDON_OPEN 10:00–11:00, LONDON 11:00–16:30, NY_OPEN 16:30–17:30, NY 17:30–24:00, OTHER 00:00–03:00`, origin: 'frozen', nullMeans: 'an unpriced symbol, or the snapshot still pending' },
  { name: 'brk_news_minutes', unit: 'signed integer minutes', source: `${BRK1}: to (−) or from (+) the nearest high-impact release of the symbol's currencies, the recorder's calendar for the login`, origin: 'frozen', nullMeans: 'no calendar for the login, no calendar currency in the symbol, or a calendar that does not cover the moment ± that distance' },
  { name: 'brk_atr', unit: UNIT.price, source: `${BRK1}: ${ATR} the ratios above are measured by, to the nearest tick; ${R4_SOURCE}`, origin: 'frozen', nullMeans: UNKNOWN, rule: 'R4' },
  { name: 'brk_computed_at', unit: UNIT.utc, source: BRK1, origin: 'frozen', nullMeans: 'pending — the pass has not filled it yet' },
  { name: 'brk_outcome', unit: 'NO_TRIGGER, FAILED, FOLLOWED or STOPPED', source: `${BRK2}. On M1 minutes after the save, counted in M5 bars, the trigger's bar the first (the owner's rulings of 2026-11-01): NO_TRIGGER = no minute reached the entry (its range, or found beyond it from where price was at the save — in at its open) before the day's end; FOLLOWED = 1.5R of its own stop reached before the stop within 24 bars, and before any failing close; FAILED = else one of the first 3 bars closed back through brk_level against the plan, whatever the stop did; STOPPED = else the stop first, OR NEITHER 1.5R nor the stop within 24 bars — "did not follow through". Both windows end at the day's end; a minute holding both levels counts the stop; ${R4_SOURCE}`, origin: 'frozen', nullMeans: UNSTAMPED, rule: 'R4' },
  { name: 'brk_outcome_at', unit: UNIT.utc, source: `${BRK2}: when it was decided — the M1 minute that reached 1.5R or the stop, the close of the failing M5 bar, or the window's end (the broker day's end for NO_TRIGGER)`, origin: 'frozen', nullMeans: UNSTAMPED },
  { name: 'brk_mfe_r', unit: UNIT.r, source: `${BRK2}: hypothetical best move from the plan's entry, in R of its own stop, truncated to hundredths — from the entry to the stop's minute or the 24-bar window's end, the entry and exit minutes giving their fills alone (EXIT-PRICE's rule). A taken trade's REAL excursion is v_trades_enriched.mfe_r, never overwritten`, origin: 'frozen', nullMeans: `${UNSTAMPED}; or NO_TRIGGER`, rule: 'R5' },
  { name: 'brk_atr_at_stamp', unit: UNIT.price, source: `${BRK2}: ${ATR} of the M5 bars closed by brk_outcome_at, so an outcome is normalised by volatility, not compared in raw dollars across price regimes (R3); ${R4_SOURCE}`, origin: 'frozen', nullMeans: `${UNSTAMPED}; or fewer than 14 M5 bars, or under half a tick`, rule: 'R3' },
  { name: 'as_of', unit: UNIT.utc, source: `${BRK1}: the moment the snapshot describes — a plan's save (a MetaTrader order's own instant, for a plan the sync made from one), a trade's entry at MetaTrader's own stamp`, origin: 'frozen', nullMeans: 'never empty' },
  ACTOR, // who played the row (SIM-4) — last, as every new column is (C6)
]
