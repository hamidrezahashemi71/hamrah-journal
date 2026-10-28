import { UNIT, type ColumnDoc } from './column.ts'

const BRK1 = 'BRK-1: computed once when the #plan or #trade is saved, frozen, never recomputed'
const BRK2 = 'BRK-2: stamped once by the end of the plan\'s broker day, frozen'
const UNKNOWN = 'not known — a missing bar window, an unpriced symbol or a stale calendar; never a default'
const R4_SOURCE = 'completed M5 bars only: a bar labelled T on timeframe N is used from T + N (R4)'

/**
 * `v_breakouts` — **empty until BRK-1**, which adds these columns to `cards` (and BRK-2's outcome columns in the same
 * migration). The shape is the contract now so a reader written today reads BRK-1's data unchanged. Every threshold is
 * a ratio or an ATR multiple, never a price-unit constant (R3); every input is from completed bars (R4).
 */
export const BREAKOUT_COLUMNS: readonly ColumnDoc[] = [
  { name: 'card_id', unit: UNIT.id, source: 'cards.id of the #plan or #trade', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'account_id', unit: UNIT.id, source: 'cards.account_id', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'mode', unit: UNIT.mode, source: 'accounts.account_type (SIM-D3)', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'journal_day', unit: UNIT.day, source: 'cards.day', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'kind', unit: 'card kind id, as cards.kind holds it', source: 'cards.kind', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'brk_level', unit: UNIT.price, source: `${BRK1}: the barrier in play`, origin: 'frozen', nullMeans: UNKNOWN },
  { name: 'brk_level_source', unit: 'PLAN_ENTRY, SWING, MAP or NONE', source: BRK1, origin: 'frozen', nullMeans: UNKNOWN },
  { name: 'brk_touch_count', unit: UNIT.count, source: `${BRK1}: prior touches in the last 120 M5 bars, tolerance 0.25 × ATR(14,M5) — a multiple of ATR, not a price constant; ${R4_SOURCE}`, origin: 'frozen', nullMeans: UNKNOWN, rule: 'R3' },
  { name: 'brk_compression_bp', unit: 'basis points of ATR (6000 = 0.60)', source: `${BRK1}: mean range of the last 6 M5 bars ÷ ATR(14,M5) — a ratio (R3); ${R4_SOURCE}`, origin: 'frozen', nullMeans: UNKNOWN, rule: 'R3' },
  { name: 'brk_overlap_bp', unit: 'basis points', source: `${BRK1}: mean body overlap of the last 6 M5 bars — a ratio (R3); ${R4_SOURCE}`, origin: 'frozen', nullMeans: UNKNOWN, rule: 'R3' },
  { name: 'brk_approach', unit: 'SPIKE, CHANNEL or NONE', source: `${BRK1}: SIG-A's discriminator; ${R4_SOURCE}`, origin: 'frozen', nullMeans: UNKNOWN, rule: 'R4' },
  { name: 'brk_bar_body_bp', unit: 'basis points of the bar\'s range', source: `${BRK1}: signal bar body ÷ its range — a ratio (R3); ${R4_SOURCE}`, origin: 'frozen', nullMeans: UNKNOWN, rule: 'R3' },
  { name: 'brk_bar_size_bp', unit: 'basis points of ATR', source: `${BRK1}: signal bar range ÷ ATR(14,M5) — a ratio (R3); ${R4_SOURCE}`, origin: 'frozen', nullMeans: UNKNOWN, rule: 'R3' },
  { name: 'brk_room_r', unit: UNIT.r, source: `${BRK1}: entry to the next opposing structural level, in R of the card's own stop — a ratio (R3)`, origin: 'frozen', nullMeans: UNKNOWN, rule: 'R3' },
  { name: 'brk_session', unit: 'LONDON_OPEN, LONDON, NY_OPEN, NY, ASIA or OTHER', source: `${BRK1}: by the broker's clock`, origin: 'frozen', nullMeans: UNKNOWN },
  { name: 'brk_news_minutes', unit: 'signed integer minutes', source: `${BRK1}: to (−) or from (+) the nearest high-impact event`, origin: 'frozen', nullMeans: 'the calendar is stale' },
  { name: 'brk_atr', unit: UNIT.price, source: `${BRK1}: ATR(14,M5) the ratios above are measured by; ${R4_SOURCE}`, origin: 'frozen', nullMeans: UNKNOWN, rule: 'R4' },
  { name: 'brk_computed_at', unit: UNIT.utc, source: BRK1, origin: 'frozen', nullMeans: 'never computed' },
  { name: 'brk_outcome', unit: 'NO_TRIGGER, FAILED, FOLLOWED or STOPPED', source: `${BRK2}; ${R4_SOURCE}`, origin: 'frozen', nullMeans: 'not stamped yet (the broker day is not over)', rule: 'R4' },
  { name: 'brk_outcome_at', unit: UNIT.utc, source: BRK2, origin: 'frozen', nullMeans: 'not stamped yet' },
  { name: 'brk_mfe_r', unit: UNIT.r, source: `${BRK2}: hypothetical best move from the plan's entry, in R of its own stop. A taken trade's REAL excursion is v_trades_enriched.mfe_r`, origin: 'frozen', nullMeans: 'not stamped yet', rule: 'R5' },
  { name: 'brk_atr_at_stamp', unit: UNIT.price, source: `${BRK2}: ATR at the stamp, so an outcome is normalised by volatility, not compared in raw dollars across price regimes (R3)`, origin: 'frozen', nullMeans: 'not stamped yet', rule: 'R3' },
]
