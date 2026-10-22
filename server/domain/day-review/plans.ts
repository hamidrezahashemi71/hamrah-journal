import type { Card } from '../../../shared/schemas/card.ts'
import type { AnalysisSource, DayFacts, PlanFactV9, PlanOutcome, PlanStateV9 } from '../../../shared/schemas/day-review.ts'
import { isNotTaken } from '../../../shared/scenarios/standing.ts'
import { analysisSourceOf, isPlan, type DayReviewInput } from './input.ts'

type SourceAccuracy = DayFacts['plans']['by_source'][number]

/**
 * **The day's plans: written, filled, not taken — and, for the ones that filled, what they came to** (D-541).
 *
 * A plan's state is the one its card shows, from the same two facts: a live trade recorded from it (filled), a closure
 * (closed), or neither (open) — and an open plan beside a filled alternative of its either/or group was not taken
 * (`isNotTaken`, the card's own reading).
 *
 * The **"analysis accuracy"** rows then ask, per source of the analysis a plan was drawn from — his own, a named AI,
 * or no analysis — how many of its plans filled and how those ended. Counts, each with its `n`: whether an AI's
 * analyses pay better than his own is a question for many days, and this is one.
 */
export function planFacts(input: DayReviewInput): DayFacts['plans'] {
  const rows = input.cards.filter(isPlan).map((card) => planFact(card, input))
  const count = (state: PlanStateV9): number => rows.filter((row) => row.state === state).length
  return {
    n: rows.length,
    filled_n: count('filled'),
    not_taken_n: count('not_taken'),
    closed_n: count('closed'),
    open_n: count('open'),
    missed_n: count('missed'),
    rows,
    by_source: accuracyBySource(rows),
  }
}

function planFact(card: Card, input: DayReviewInput): PlanFactV9 {
  const trades = input.recorded.filter((trade) => trade.from_plan_card_id === card.id)
  const state = planState(card, trades.length > 0, input)
  return {
    card_id: card.id,
    occurred_at: card.occurred_at,
    symbol: card.symbol,
    direction: card.direction,
    group_id: card.scenario_group_id,
    label: card.scenario_label,
    state,
    outcome: state === 'filled' ? planOutcome(trades, input.recordedSettling) : null,
    analysis_source: analysisSourceOf(card, input),
  }
}

/**
 * Filled wins over closed, as on the card: a plan whose order filled is not one he walked away from. Missed (GREEN-3)
 * comes last — only an open plan can be marked, and one that filled or closed since is what it became.
 */
function planState(card: Card, filled: boolean, input: DayReviewInput): PlanStateV9 {
  if (filled) return 'filled'
  if (input.closedPlanIds.includes(card.id)) return 'closed'
  if (isNotTaken(input.members, card.id)) return 'not_taken'
  return card.missed_at === null ? 'open' : 'missed'
}

/**
 * **What a filled plan came to, read from how its trade was closed** — the reason MetaTrader gave each closing deal.
 *
 * - no close yet, or a part of the position still open → `open`;
 * - any close whose reason was never read (a result he typed, or one synced before 0024) → `not_read`: not guessed;
 * - every close at the target → `target`; every close at the stop → `stop`; every close by hand → `other`;
 * - closes that disagree (half at the target, the rest at the stop) → `mixed`.
 */
export function planOutcome(
  trades: readonly Pick<Card, 'id' | 'volume_lots_hundredths'>[],
  settling: readonly Pick<Card, 'settles_card_id' | 'exit_reason' | 'closed_volume_lots_hundredths'>[],
): PlanOutcome {
  const ids = trades.map((trade) => trade.id)
  const closes = settling.filter((card) => card.settles_card_id !== null && ids.includes(card.settles_card_id))
  const reasons = closes.map((card) => card.exit_reason)
  const [first] = reasons
  if (first === undefined || partlyOpen(trades, closes)) return 'open'
  if (reasons.includes(null) || first === null) return 'not_read'
  if (reasons.some((reason) => reason !== first)) return 'mixed'
  return first === 'TARGET' ? 'target' : first === 'STOP' ? 'stop' : 'other'
}

/**
 * A part of the position is still open: every close says how much it closed, and together they are less than was
 * opened. A first target taken with the rest still running is not "reached its target" yet. Where a close does not
 * say its volume (a result he typed), this is not known and nothing is concluded from it.
 */
function partlyOpen(trades: readonly Pick<Card, 'volume_lots_hundredths'>[], closes: readonly Pick<Card, 'closed_volume_lots_hundredths'>[]): boolean {
  const opened = trades.map((trade) => trade.volume_lots_hundredths)
  const closed = closes.map((close) => close.closed_volume_lots_hundredths)
  if (opened.includes(null) || closed.includes(null)) return false
  const sum = (values: readonly (number | null)[]): number => values.flatMap((value) => (value === null ? [] : [value])).reduce((total, value) => total + value, 0)
  return sum(closed) < sum(opened)
}

const sameSource = (one: AnalysisSource, other: AnalysisSource): boolean =>
  one.how === other.how && (one.how !== 'ai' || other.how !== 'ai' || one.source_id === other.source_id)

/** One row per source that a plan of the day names, in the order the plans were written. */
function accuracyBySource(rows: readonly PlanFactV9[]): SourceAccuracy[] {
  const sources = rows.map((row) => row.analysis_source).filter((source, index, all) => all.findIndex((one) => sameSource(one, source)) === index)
  return sources.map((source) => {
    const plans = rows.filter((row) => sameSource(row.analysis_source, source))
    const filled = plans.filter((row) => row.state === 'filled')
    const target = filled.filter((row) => row.outcome === 'target').length
    const stop = filled.filter((row) => row.outcome === 'stop').length
    return { source, plans_n: plans.length, filled_n: filled.length, target_n: target, stop_n: stop, undecided_n: filled.length - target - stop }
  })
}
