/**
 * **The statistics page's order — one list** (STATS-1A, D-893; G-RES ordering, Toma A, BRK-3's placement). Part 1's
 * blocks are drawn; part 2's (STATS-1B, the next session) hold their place here and draw nothing, and carry no copy
 * (scope-warden's must-fix 6), so filling one is adding its block — never re-ordering the page.
 */
export const STATS_SECTIONS = [
  { id: 'execution', part: 1 }, // «اجرای پلن» — the page opens with it (Toma A)
  { id: 'jeff-2x2', part: 2 }, // Jeff's process × outcome 2×2 (the 2026-10-30 amendment C)
  { id: 'skill-scores', part: 2 }, // the three monthly skill scores (amendment D)
  { id: 'equity', part: 1 }, // «منحنی اکوئیتی» (Toma B)
  { id: 'works', part: 1 }, // «چه چیزی کار می‌کند» (G-RES: first)
  { id: 'breakout-anticipation', part: 2 }, // BRK-3 A «پیش‌بینی بریک‌اوت» — before the costs
  { id: 'move-capture', part: 2 }, // BRK-3 B «ضبط حرکت»
  { id: 'costs', part: 1 }, // «چه چیزی هزینه داشت», then the mistake table
  { id: 'small', part: 1 }, // every cell under five trades, n only
  { id: 'missed', part: 1 }, // the missed setups and their GREEN-3 verdicts
  { id: 'mechanical-vs-me', part: 2 }, // «مکانیکی در برابر من» (SIM-4)
  { id: 'speed', part: 2 }, // speed facts: analysis → plan, plan → send (PLAN-3 §4)
] as const

export type StatsSectionId = (typeof STATS_SECTIONS)[number]['id']
export type DrawnSectionId = Extract<(typeof STATS_SECTIONS)[number], { part: 1 }>['id']

export const DRAWN_SECTIONS = STATS_SECTIONS.filter((section): section is Extract<(typeof STATS_SECTIONS)[number], { part: 1 }> => section.part === 1).map((section) => section.id)
