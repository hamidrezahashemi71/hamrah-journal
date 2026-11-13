/**
 * **The statistics page's order — one list** (STATS-1A, D-893; G-RES ordering, Toma A, BRK-3's placement). STATS-1B
 * (D-905 … D-907) filled the six places part 1 held, where they stood — no block moved. The weekly `stats.md` carries
 * STATS-1B's six right after «اجرای پلن» (the brief). STATS-1C (D-986, D-987): the KPI row is the page's top — his B1
 * "a top KPI row", above «اجرای پلن» by his approval (Toma A's opening block now second) — then the outcome split,
 * rolling expectancy and the per-play table; the daily P&L beside the curve; the trade table after the missed setups.
 */
export const STATS_SECTIONS = [
  'kpi', // STATS-1C B1 + A1/A2: win rate, trades, expectancy with its interval, avg win / loss, drawdown against the caps
  'execution', // «اجرای پلن» (Toma A) — first until STATS-1C's KPI row
  'outcomes', // STATS-1C B3: the outcome split as one segmented bar, the win rate beside it
  'rolling', // STATS-1C A3: the last 20 and 50 trades' expectancy, as a line
  'plays', // STATS-1C A4: per play (setup), the two without a play among them
  'jeff-2x2', // Jeff's process × outcome 2×2 (the 2026-10-30 amendment C)
  'skill-scores', // the three monthly skill scores (amendment D)
  'equity', // «منحنی اکوئیتی» (Toma B)
  'daily', // STATS-1C B2: daily P&L bars with the running total
  'works', // «چه چیزی کار می‌کند» (G-RES: first)
  'breakout-anticipation', // BRK-3 A «پیش‌بینی بریک‌اوت» — before the costs
  'move-capture', // BRK-3 B «ضبط حرکت»
  'costs', // «چه چیزی هزینه داشت», then the mistake table
  'small', // every cell under five trades, n only
  'missed', // the missed setups and their GREEN-3 verdicts
  'trades', // STATS-1C B4: the trade table — new — with «طبق پلن» and «R:R هدف»
  'mechanical-vs-me', // «مکانیکی در برابر من» (SIM-4)
  'speed', // speed facts: analysis → plan, plan → send (PLAN-3 §4)
] as const

export type StatsSectionId = (typeof STATS_SECTIONS)[number]
