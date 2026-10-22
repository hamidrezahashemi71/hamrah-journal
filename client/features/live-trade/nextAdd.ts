import type { PropFigures } from '../../../shared/live-guard/prop.ts'
import type { PropDrawdown } from '../../../shared/live-guard/prop-drawdown.ts'
import type { SizingStatus } from '../../../shared/live-guard/sizing-status.ts'
import type { BudgetStatus } from '../../../shared/live-guard/status.ts'
import type { Direction } from '../../../shared/schemas/primitives.ts'
import type { InstrumentSpec } from '../../../shared/risk.ts'
import { sizingAnswer, type Blocked, type SizingAnswer } from '../sizing/sizingAnswer.ts'

/**
 * **«افزودن بعدی»: the next leg of this card's pyramid, at the price now** (FIELD-1B item 3, D-580). Pure, and **the
 * sizing panel's own answer** — `sizingAnswer`, read from the guard's last status (D-418), so the card cannot size a
 * leg the panel or R11 would judge otherwise. It writes nothing.
 *
 * What it adds is where the leg starts: the entry is the side of the quote that would fill it — the Ask for a long,
 * the Bid for a short — and the stop is that entry less the distance he typed (more, for a short), in price units.
 * Then B6 is said by leg number, from `at_risk_legs`; the adds' maximum and the minimum volume in his brief's own
 * words; every other reason the panel gives, in the panel's.
 *
 * R10, R11 and R12 are not judged here: the guard owns them.
 */
export interface NextAddInput {
  readonly budget: BudgetStatus | null
  readonly sizing: SizingStatus
  readonly symbol: string
  readonly direction: Direction
  readonly instrument: InstrumentSpec | null
  /** The latest quote; null while none is held — then nothing is sized. */
  readonly quote: { readonly bid_scaled: number; readonly ask_scaled: number } | null
  /** «فاصلهٔ حد ضرر», in the price's integers; null for an empty or unreadable box. */
  readonly distanceScaled: number | null
  /** w_ctx × w_news, as the panel weighs it (CTX-1); null while it is not read. */
  readonly weightBp: number | null
  /** The prop firm's limits as the guard last measured them: the open-risk limit caps the lots (PROP-1). */
  readonly prop: PropFigures | null
  /** The firm's two ceilings as the guard last measured them: they cap the lots too (PROP-2, D-678). */
  readonly propDrawdown?: PropDrawdown | null
}

export type BreakEvenLine =
  /** B6 holds: every open leg of the pyramid is at break-even or beyond. */
  | { readonly state: 'all' }
  /** Not yet, and which: `legs` by number, and `unnumbered` when a leg at risk is one the deals do not number. */
  | { readonly state: 'not-yet'; readonly legs: readonly number[]; readonly unnumbered: boolean }

export interface NextAdd {
  readonly entry_scaled: number | null
  readonly stop_scaled: number | null
  readonly answer: SizingAnswer
  readonly breakEven: BreakEvenLine
  readonly maxAdds: boolean
  /** The lots at this distance fall below the symbol's minimum. */
  readonly belowMin: boolean
  /** Every other reason the panel gives, in its order. */
  readonly blocked: readonly PanelReason[]
}

/** Said in this block's own lines, not the panel's: B6 by leg number, and the maximum. */
type OwnReason = 'earlier-leg' | 'max-adds'
export type PanelReason = Exclude<Blocked, OwnReason>
const isPanelReason = (reason: Blocked): reason is PanelReason => reason !== 'earlier-leg' && reason !== 'max-adds'

export function nextAdd(input: NextAddInput): NextAdd {
  const { quote, distanceScaled, direction } = input
  const entry_scaled = quote === null ? null : direction === 'LONG' ? quote.ask_scaled : quote.bid_scaled
  const stop_scaled = entry_scaled === null || distanceScaled === null || distanceScaled <= 0
    ? null
    : entry_scaled + (direction === 'LONG' ? -distanceScaled : distanceScaled)

  const answer = sizingAnswer({
    budget: input.budget, sizing: input.sizing, symbol: input.symbol, direction, instrument: input.instrument,
    entryScaled: entry_scaled, stopScaled: stop_scaled, targetScaled: null,
    fixedExitPlan: false, setupRrMinHundredths: null, weightBp: input.weightBp, prop: input.prop, propDrawdown: input.propDrawdown ?? null,
  })
  const pyramid = input.sizing.pyramids.find((one) => one.symbol === input.symbol && one.direction === direction)
  return {
    entry_scaled, stop_scaled, answer,
    breakEven: pyramid === undefined || pyramid.at_risk === 0 ? { state: 'all' } : { state: 'not-yet', legs: pyramid.at_risk_legs, unnumbered: pyramid.at_risk_legs.length < pyramid.at_risk },
    maxAdds: answer.blocked.includes('max-adds'),
    belowMin: answer.size.state === 'too-small',
    blocked: answer.blocked.filter(isPanelReason),
  }
}
