import { tradeExcursion } from '../../../shared/excursion.ts'
import { definitionFor } from '../../../shared/instrument-definition.ts'
import { withinHours } from '../../../shared/live-guard/r6-r7-openings.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { levelTimeline } from '../../../shared/level-moves/timeline.ts'
import type { ChecklistState, DayFacts, LevelMoveFact, TradeFactV4 } from '../../../shared/schemas/day-review.ts'
import { checklistOf, effectiveSetup } from '../../../shared/setups/index.ts'
import { tradeOutcome } from '../../../shared/trade-outcome.ts'
import { analysisSourceOf, isTrade, type DayReviewInput } from './input.ts'

const MINUTES_IN_AN_HOUR = 60

/**
 * **One row per position — a `#trade` card — and the day's sums over them** (D-541).
 *
 * Every figure is one the card already shows, from the function that shows it: net and R are `tradeOutcome`'s, the
 * excursion is `tradeExcursion`'s, the setup is `effectiveSetup`'s. Nothing is worked out a second way here, so the
 * review cannot disagree with the card.
 */
export function tradeFacts(input: DayReviewInput): DayFacts['trades'] {
  const rows = input.cards.filter(isTrade).map((card) => tradeFact(card, input))
  const closed = rows.flatMap((row) => (row.net_minor === null ? [] : [row.net_minor]))
  const inR = rows.flatMap((row) => (row.r_hundredths === null ? [] : [row.r_hundredths]))
  return {
    n: rows.length,
    closed_n: closed.length,
    net_minor: closed.length === 0 ? null : closed.reduce((total, minor) => total + minor, 0),
    r_sum_hundredths: inR.length === 0 ? null : inR.reduce((total, r) => total + r, 0),
    r_n: inR.length,
    rows,
  }
}

function tradeFact(card: Card, input: DayReviewInput): TradeFactV4 {
  const instrument = definitionFor(input.instruments, card.symbol)
  const outcome = tradeOutcome(card, input.settling.filter((one) => one.settles_card_id === card.id), instrument ?? undefined)
  const excursion = tradeExcursion(card)
  const firstLeg = card.pyramid_id === null ? null : (input.firstLegs.find((leg) => leg.mt5_ticket === card.pyramid_id && leg.id !== card.id) ?? null)
  const setup = effectiveSetup(card.setup_id, firstLeg?.setup_id ?? null)
  const plan = card.from_plan_card_id === null ? null : (input.linkedPlans.find((one) => one.id === card.from_plan_card_id) ?? null)

  return {
    card_id: card.id,
    occurred_at: card.occurred_at,
    symbol: card.symbol,
    direction: card.direction,
    pyramid_id: card.pyramid_id,
    leg_index: card.leg_index,
    state: outcome.state,
    net_minor: outcome.state === 'closed' ? outcome.net_minor : null,
    r_hundredths: outcome.state === 'closed' ? outcome.r_hundredths : null,
    mfe_r_hundredths: excursion?.mfe_r_hundredths ?? null,
    mae_r_hundredths: excursion?.mae_r_hundredths ?? null,
    exit_efficiency_bp: excursion?.exit_efficiency_bp ?? null,
    setup_id: setup?.id ?? null,
    setup_inherited: setup?.inherited ?? false,
    checklist: checklistState(checklistOf(input.setups, setup?.id ?? null), card.checklist_answers),
    adherence: card.plan_adherence,
    mistake_tags: card.mistake_tags ?? [],
    has_reason: card.body.trim() !== '',
    from_plan: card.from_plan_card_id !== null,
    analysis_source: analysisSourceOf(plan, input),
    in_window: inWindow(card.occurred_at, input.settings),
    moves: instrument === null ? [] : movesOf(card, input, instrument.price_scale),
  }
}

/**
 * **Its stop and target moves, as the card draws them** (STOP-HIST-1, D-572) — `levelTimeline`'s steps after the initial
 * value, the gap step included, so the review and the card cannot disagree. None without a definition to scale them by.
 */
function movesOf(card: Card, input: DayReviewInput, priceScale: number): LevelMoveFact[] {
  const moves = card.mt5_position_ticket === null ? [] : (input.levelMoves[card.mt5_position_ticket] ?? [])
  return (['SL', 'TP'] as const).flatMap((level) =>
    levelTimeline({ trade: card, moves, level, priceScale }).filter((step) => !step.initial).map((step) => ({
      level, broker_time: step.broker_time, price_scaled: step.price_scaled, price_scale: priceScale, widened: step.widened, gap: step.gap,
    })),
  )
}

/**
 * **Complete is every item answered yes.** One "no" is incomplete, whatever else is blank; otherwise an item he has
 * not answered leaves it unanswered — never read as a no. A setup with no checklist, or no setup, has nothing to answer.
 */
export function checklistState(items: readonly string[], answers: Card['checklist_answers']): ChecklistState {
  if (items.length === 0) return 'none'
  const given = items.map((item) => answers?.[item] ?? null)
  if (given.includes('NO')) return 'incomplete'
  return given.every((answer) => answer === 'YES') ? 'complete' : 'unanswered'
}

/**
 * Whether the trade was opened inside his allowed hours — by the minute of HIS day, which a card's instant carries in
 * its own digits (`occurredAtFor` writes it in his offset; `clockTime` prints the same digits on the card).
 */
function inWindow(occurredAt: string, settings: DayReviewInput['settings']): boolean | null {
  const { allowed_from_minute: from, allowed_to_minute: to } = settings
  if (from === null || to === null) return null
  const minute = Number(occurredAt.slice(11, 13)) * MINUTES_IN_AN_HOUR + Number(occurredAt.slice(14, 16))
  return withinHours(minute, from, to)
}
