import { BREAKOUT_RULES, type BreakoutRules } from '../../breakout/rules.ts'
import type { BreakoutOutcome } from '../../schemas/breakout.ts'
import type { ExitReason } from '../../schemas/exit-facts.ts'
import { exitWhyOf, type ExitWhy } from '../../schemas/exit-why.ts'
import type { Direction } from '../../schemas/primitives.ts'
import { ceilDiv } from '../../sp2l/params.ts'

/**
 * **EARLY_EXIT — closed by hand short of the plan's aim, and the move reached it after he was out** (SMB7-A, D-927;
 * mistake #6's first half, tagged EXITED_EARLY). From what is stored, never a new reading of bars:
 *
 * 1. **The last close was manual** — `exitWhyOf` of the latest settling card is OTHER (MetaTrader's word for every close
 *    that was neither stop nor target) or his FEAR. His own reason naming a rule, or a reason never read, is no suspect.
 * 2. **The aim, on BRK-2's own basis** — the plan as first saved (revision 0, D-869), of the trade's own side and
 *    symbol, the risk its stamp measured in: its target in R, rounded up, when it lies on the winning side; else the
 *    stamp's own 1.5R mark. **The move never reached the aim while he held** — the trade's best price (the excursion
 *    read's MFE, D-475; every fill of his is on that path) is short of the aim's price — so every close of his, a part
 *    or the last, was short of it too (`data-integrity-reviewer`, m1: an average exit could hide a last part taken at
 *    the target).
 *    **A half of a two-target plan is held to its own target** (PLAN-PARTS-2, D-1244): the second to the second. A half whose own
 *    target the first save did not hold, or a trade of a two-target plan whose half is not known, is no suspect.
 * 3. **After he was out** — the stamp is FOLLOWED, and its instant (the opening of the first minute price touched 1.5R
 *    from the trigger, D-876) is at least two minutes after the last close: one for the bar's own width, one for the
 *    whole minute two clock readings can differ by (the reviewer's m2). Price never reached the aim while he held and
 *    touched 1.5R only later, so a lower aim was crossed later too, and a higher one — at or beyond 1.5R — first came
 *    then. FAILED and STOPPED stamps do not say when, so they say nothing.
 * 4. **The move reached the aim** — the stamp's best move ≥ the aim: truncated against rounded up, so a case may be
 *    missed and none is made up.
 *
 * Null whenever any of it is missing: unknown never accuses. Instants are stored data; no clock is read (rule 8).
 */
export interface EarlyExitEvidence {
  readonly rule: 'EARLY_EXIT'
  /** What the move reached after he was out: the plan's target, or BRK-2's 1.5R mark when it had none. */
  readonly aim: 'TARGET' | 'FOLLOW_MARK'
  /** The aim in hundredths of R on the stamp's basis, rounded up. */
  readonly aim_r_hundredths: number
}

export interface EarlyExitClose {
  readonly id: string
  readonly occurred_at: string
  readonly exit_reason: ExitReason | null
  readonly exit_why: ExitWhy | null
}

/** The plan as first saved — its revision 0 (`firstValuesOf`); null when the journal cannot say (D-866). */
export interface FirstSavedPlan {
  readonly symbol: string | null
  readonly direction: Direction | null
  readonly entry_scaled: number | null
  readonly stop_scaled: number | null
  readonly target_scaled: number | null
  readonly target2_scaled: number | null
}

/** The plan's BRK-2 stamp, as its snapshot holds it. */
export interface PlanStamp {
  readonly brk_outcome: BreakoutOutcome | null
  readonly brk_outcome_at: string | null
  readonly brk_mfe_r_hundredths: number | null
}

export interface EarlyExitInput {
  readonly trade: { readonly direction: Direction | null; readonly symbol: string | null; readonly mfe_price_scaled: number | null; readonly order_part: 1 | 2 | null }
  /** The cards that settle the trade. */
  readonly closes: readonly EarlyExitClose[]
  readonly plan: FirstSavedPlan | null
  readonly stamp: PlanStamp | null
}

const MANUAL: readonly ExitWhy[] = ['OTHER', 'FEAR']
/** Two minutes between his last close and the mark's opening — a minute bar's width, and a whole minute of clock residual. */
const AFTER_EXIT_MS = 120_000
const HUNDREDTHS = 100

/** The latest close by its instant, then its id (`closeReasons`' order); null with none, or an instant unreadable. */
function lastClose(closes: readonly EarlyExitClose[]): EarlyExitClose | null {
  const timed = closes.map((one) => ({ one, at: Date.parse(one.occurred_at) }))
  if (timed.length === 0 || timed.some((close) => Number.isNaN(close.at))) return null
  return timed.reduce((latest, close) => (close.at > latest.at || (close.at === latest.at && close.one.id > latest.one.id) ? close : latest)).one
}

export function earlyExitOf({ trade, closes, plan, stamp }: EarlyExitInput, rules: BreakoutRules = BREAKOUT_RULES): EarlyExitEvidence | null {
  const last = lastClose(closes)
  if (last === null || plan === null || stamp === null) return null
  const why = exitWhyOf(last)
  if (why === null || !MANUAL.includes(why)) return null

  const { direction, mfe_price_scaled: best } = trade
  const { entry_scaled: entry, stop_scaled: stop } = plan
  if (trade.order_part === 2 ? plan.target2_scaled === null : trade.order_part === null && plan.target2_scaled !== null) return null
  const target = trade.order_part === 2 ? plan.target2_scaled : plan.target_scaled
  // Another side or symbol than the trade's is not the plan he took: its prices say nothing of his (the reviewer's M1).
  if (direction === null || plan.direction !== direction || trade.symbol === null || plan.symbol !== trade.symbol) return null
  if (entry === null || stop === null || best === null) return null
  const long = direction === 'LONG'
  if (long ? stop >= entry : stop <= entry) return null
  const risk = Math.abs(entry - stop)

  const { num, den } = rules.outcome.followR
  const aimed = target !== null && (long ? target > entry : target < entry)
  const reach = ceilDiv(risk * num, den)
  const aim = aimed
    ? { kind: 'TARGET' as const, r: ceilDiv(Math.abs(target - entry) * HUNDREDTHS, risk), price: target }
    : { kind: 'FOLLOW_MARK' as const, r: ceilDiv(HUNDREDTHS * num, den), price: long ? entry + reach : entry - reach }
  if (long ? best >= aim.price : best <= aim.price) return null

  if (stamp.brk_outcome !== 'FOLLOWED' || stamp.brk_outcome_at === null || stamp.brk_mfe_r_hundredths === null) return null
  const after = Date.parse(stamp.brk_outcome_at) - Date.parse(last.occurred_at)
  if (!(after >= AFTER_EXIT_MS)) return null // NaN — an instant unreadable — is never "after"
  if (stamp.brk_mfe_r_hundredths < aim.r) return null
  return { rule: 'EARLY_EXIT', aim: aim.kind, aim_r_hundredths: aim.r }
}
