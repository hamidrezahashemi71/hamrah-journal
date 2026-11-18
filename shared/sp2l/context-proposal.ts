import type { DayContextValue } from '../schemas/day-context.ts'
import { M1_SECONDS, M5_SECONDS, settledM5FromM1, trueRangeSum, type OhlcBar } from './bars.ts'
import { CONTEXT_RULES, floorDiv } from './params.ts'

/**
 * **The 09:30 context proposal** (SIG-A item 1, D-855) — `pyramid_run.py`'s day context, bit for bit (`fixture.test.ts`:
 * the October file's 13 labels). Pure.
 *
 * From the M5 bars of [01:00, 09:30) broker: ratio = (close − open) / (high − low) of the window as one bar, and
 * move = |close − open| / ATR(14, M5) at its last bar, true range. Trend UP when ratio ≥ 0.6 and move ≥ 3; DOWN when
 * ratio ≤ −0.6 and move ≥ 3; otherwise RANGE (the script's `TR`). Fewer than 60 M5 bars: no label at all — «نامعلوم».
 *
 * A PROPOSAL, never the day's context: his call in CTX-1 stays the only one in force, and accepting this writes a normal
 * CTX-1 row (SIG-A §1).
 *
 * The two figures are kept as whole numbers truncated toward zero — `ratio_bp` in ten-thousandths, `move_atr_hundredths`
 * in hundredths — so the figures this function writes lie on their label's side of each threshold: `ratio ≥ 0.6 ⇔
 * ratio_bp ≥ 6000`. That is this function's rule, not the table's: the thresholds are research inputs (SIG-C §3), and a
 * CHECK holding them would make every parameter ruling a table rebuild (D-859).
 */

export type ProposedLabel = DayContextValue

export type ContextProposal =
  | { readonly state: 'unknown'; readonly m5_bars: number }
  | {
    readonly state: 'proposed'
    readonly label: ProposedLabel
    readonly ratio_bp: number
    readonly move_atr_hundredths: number
    readonly m5_bars: number
  }

const BP = 10_000
const HUNDREDTHS = 100

/** The M1 bars the window needs, broker clock, both bounds inclusive: 01:00 to 09:29 of the day starting at `dayStart`. */
export function contextReadWindow(dayStart: number): { readonly from: number; readonly to: number } {
  return { from: dayStart + CONTEXT_RULES.fromMinute * M1_SECONDS, to: dayStart + CONTEXT_RULES.toMinute * M1_SECONDS - M1_SECONDS }
}

/** When the window's last M5 bar (09:25) has closed: 09:30 broker. Nothing is proposed before it (R4). */
export function contextDueAt(dayStart: number): number {
  return dayStart + CONTEXT_RULES.toMinute * M1_SECONDS
}

/**
 * **How many M5 bars the morning window holds** — [01:00, 09:30) — and so how many the re-check measures: the owner's
 * ruling of 2026-11-17 (UX-10B, Q3), derived from the window's own bounds so the two can never drift apart.
 */
export const RECHECK_BARS = ((CONTEXT_RULES.toMinute - CONTEXT_RULES.fromMinute) * M1_SECONDS) / M5_SECONDS

/**
 * **The re-check: the same reading over the last 102 closed M5 bars** (UX-10B item 8, D-1019). `m1` is a window read through
 * the minute now forming, so `settledM5FromM1` never uses the bucket that minute is in. A description of the session so
 * far, not a forecast, and not the day's context.
 */
export function recheckOfM1(m1: readonly OhlcBar[]): { readonly proposal: ContextProposal; readonly lastBarTime: number | null } {
  const bars = settledM5FromM1(m1).slice(-RECHECK_BARS)
  return { proposal: proposalOfBars(bars), lastBarTime: bars.at(-1)?.time ?? null }
}

/** The reading of a run of M5 bars: the 09:30 window's, `m5FromM1` of its M1 bars closed by 09:30, or the re-check's. */
export function proposalOfBars(m5: readonly OhlcBar[]): ContextProposal {
  const first = m5[0]
  const last = m5.at(-1)
  if (first === undefined || last === undefined || m5.length < CONTEXT_RULES.minBars) return { state: 'unknown', m5_bars: m5.length }

  const move = last.close - first.open
  const high = Math.max(...m5.map((bar) => bar.high))
  const low = Math.min(...m5.map((bar) => bar.low))
  const range = high - low
  // At least 60 bars, so the 14 true ranges ending at the last bar, and the close before them, are all inside the window.
  const atrSum = trueRangeSum(m5, m5.length - 1, CONTEXT_RULES.atrBars) ?? 0

  // The script's `ratio = … if h > l else 0` and `mv = … if a else 0`.
  const ratioBp = range > 0 ? truncDiv(move * BP, range) : 0
  const moveHundredths = atrSum > 0 ? floorDiv(Math.abs(move) * CONTEXT_RULES.atrBars * HUNDREDTHS, atrSum) : 0
  const { num, den } = CONTEXT_RULES.ratioMin
  const moved = atrSum > 0 && Math.abs(move) * CONTEXT_RULES.atrBars >= CONTEXT_RULES.moveAtrMin * atrSum
  const label: ProposedLabel = moved && range > 0 && move * den >= num * range ? 'UP' : moved && range > 0 && move * den <= -num * range ? 'DOWN' : 'RANGE'
  return { state: 'proposed', label, ratio_bp: ratioBp, move_atr_hundredths: moveHundredths, m5_bars: m5.length }
}

/** `n / d` truncated toward zero, d > 0. */
function truncDiv(n: number, d: number): number {
  return n < 0 ? -floorDiv(-n, d) : floorDiv(n, d)
}
