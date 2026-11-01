import { M5_SECONDS, settledM5FromM1, type OhlcBar } from '../sp2l/bars.ts'

/**
 * **BRK-1's numbers — the brief's and the owner's plan-mode rulings of 2026-11-01** (D-867). Every one is a count of
 * bars, a ratio or a span of time: none is in price units (RESEARCH_RULES R3). BRK-STUDY-1 ports these exactly; a change
 * here is an owner's ruling that changes it there too (the brief's hard rule), never an edit to make a test pass.
 */
export const BREAKOUT_RULES = {
  /** Touches and swings: the last 120 M5 rows (the brief). */
  windowBars: 120,
  /** ATR(14, M5), true range — SIG-A's `trueRangeSum` (ruling 3). */
  atrBars: 14,
  /** Compression, overlap and the channel's drift: the last 6 M5 rows (the brief). */
  recentBars: 6,
  /** The level's band: ± ¼ × ATR (the brief; AMENDMENT A). */
  tolerance: { num: 1, den: 4 },
  /** A swing beats this many rows on each side, strictly (ruling 2). */
  swingSide: 2,
  /** No M5 bar ended in the quarter hour before the moment: the market was shut, and there is no window to read. */
  freshSeconds: 15 * 60,
  /** How far back the M1 read reaches for 120 rows — a weekend and its two sessions. */
  lookbackSeconds: 3 * 86_400,
  /**
   * BRK-2's stamp (the brief; the owner's rulings of 2026-11-01, D-876) — N, "a setting", is this number, never a field
   * he types: a changed N makes every frozen stamp before it incomparable. Bars are M5, the trigger's bar the first of
   * each window (R2); the follow-through mark is 1.5R of the plan's own stop.
   */
  outcome: { followBars: 24, failBars: 3, followR: { num: 3, den: 2 } },
} as const

export type BreakoutRules = typeof BREAKOUT_RULES

export const BP = 10_000

/**
 * **The M5 rows the moment can see** (R4, the D-859 rule carried to BRK-1): built from M1 read through the minute now
 * forming, each bucket kept only once MetaTrader has printed after it (`settledM5FromM1`, no clock), and only the buckets
 * that ended by `asOf` — a bar labelled `T` exists from `T + 5 min`. Null when none ended in the quarter hour before
 * `asOf`: then every bar figure is unknown, never read from a session that had closed.
 */
export function rowsAt(rawM1: readonly OhlcBar[], asOf: number, rules: BreakoutRules = BREAKOUT_RULES): readonly OhlcBar[] | null {
  return fresh(settledM5FromM1(rawM1).filter((row) => row.time + M5_SECONDS <= asOf), asOf, rules)
}

const fresh = (rows: readonly OhlcBar[], asOf: number, rules: BreakoutRules): readonly OhlcBar[] | null => {
  const last = rows.at(-1)
  return last === undefined || last.time + M5_SECONDS < asOf - rules.freshSeconds ? null : rows
}

export type MomentRows = { readonly state: 'wait' } | { readonly state: 'ready'; readonly rows: readonly OhlcBar[] | null }

/**
 * **Whether the moment's rows can be read yet — they are frozen once, so never too early** (R4 without a clock, D-859's
 * rule; found building the pass, D-872). A bar ending at or before `asOf` is settled once MetaTrader has printed a
 * minute at or after the 5-minute boundary at or before `asOf`: until then a look a second after the save would miss
 * the bar that had just closed, for good — so it waits. **Only a print proves it, never a quiet clock** (D-880, BRK-2's
 * standard — the owner's ruling on D-879's M1): a market shut in its daily break and a terminal whose cache has a hole
 * look the same by the clock, so a plan saved in a shut market waits for the reopen's first print — after which its
 * last bucket is settled, and `rowsAt` reads its bar figures NULL when none ended in the quarter hour before.
 */
export function rowsWhenReady(rawM1: readonly OhlcBar[], asOf: number, rules: BreakoutRules = BREAKOUT_RULES): MomentRows {
  const boundary = asOf - (((asOf % M5_SECONDS) + M5_SECONDS) % M5_SECONDS)
  if ((rawM1.at(-1)?.time ?? Number.NEGATIVE_INFINITY) >= boundary) return { state: 'ready', rows: rowsAt(rawM1, asOf, rules) }
  return { state: 'wait' }
}
