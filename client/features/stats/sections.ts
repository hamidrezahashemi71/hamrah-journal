/**
 * **The statistics page's order — one list** (STATS-1A, D-893; G-RES ordering, Toma A, BRK-3's placement). STATS-1B
 * (D-905 … D-907) filled the six places part 1 held, where they stood — no block moved. The weekly `stats.md` carries
 * STATS-1B's six right after «اجرای پلن» (the brief).
 */
export const STATS_SECTIONS = [
  'execution', // «اجرای پلن» — the page opens with it (Toma A)
  'jeff-2x2', // Jeff's process × outcome 2×2 (the 2026-10-30 amendment C)
  'skill-scores', // the three monthly skill scores (amendment D)
  'equity', // «منحنی اکوئیتی» (Toma B)
  'works', // «چه چیزی کار می‌کند» (G-RES: first)
  'breakout-anticipation', // BRK-3 A «پیش‌بینی بریک‌اوت» — before the costs
  'move-capture', // BRK-3 B «ضبط حرکت»
  'costs', // «چه چیزی هزینه داشت», then the mistake table
  'small', // every cell under five trades, n only
  'missed', // the missed setups and their GREEN-3 verdicts
  'mechanical-vs-me', // «مکانیکی در برابر من» (SIM-4)
  'speed', // speed facts: analysis → plan, plan → send (PLAN-3 §4)
] as const

export type StatsSectionId = (typeof STATS_SECTIONS)[number]
