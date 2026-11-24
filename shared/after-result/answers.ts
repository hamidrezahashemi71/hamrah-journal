import type { Card } from '../schemas/card.ts'
import type { AfterResultFact, AfterResultQuestion } from '../schemas/after-result.ts'
import type { EntryTrigger } from '../schemas/entry-trigger.ts'
import type { MoodRow } from '../trade-stamps/broker-wall.ts'
import { asksTrigger, playKindOf } from './asks.ts'
import { closingPositions, legClosedAt, moodAfter, type ClosingCard, type ClosingTrade } from './closing.ts'

/**
 * **Each closing result and his answers at it** (HOUG-1 items 1 + 6, D-1024) — pure; the server reads, this decides.
 * The dialog asks what is missing, the line under the result shows what was given, and the strip under «روز تمام شد»
 * counts what was left. Every answer is read where it is kept: the mood as a `day_moods` row at or after the close
 * (`moodAfter`), «طبق پلن؟» as the first leg's `plan_adherence`, the trigger as its `entry_triggers` row (0076).
 */
export interface AfterResultInput {
  readonly trades: readonly (ClosingTrade & Pick<Card, 'symbol' | 'direction' | 'setup_id' | 'plan_adherence' | 'from_plan_card_id'>)[]
  readonly settling: readonly (ClosingCard & Pick<Card, 'account_id' | 'day'>)[]
  readonly moods: readonly MoodRow[]
  /** The trigger answered, by the first leg's id. */
  readonly triggers: ReadonlyMap<string, EntryTrigger>
  /** The first leg's plan age at its fill (`tradeStamps`), by its id; a trade not stamped has none. */
  readonly planAges: ReadonlyMap<string, number | null>
}

/** Every closing result among the input's settling cards, in the order the positions closed. */
export function afterResultsOf(input: AfterResultInput): AfterResultFact[] {
  const closing = closingPositions(input.trades, input.settling)
  const facts: AfterResultFact[] = []
  for (const result of input.settling) {
    const legs = closing.get(result.id) ?? []
    const trade = legs[0]
    if (trade === undefined) continue
    facts.push({
      result_card_id: result.id, trade_card_id: trade.id,
      // Every leg takes the answer (UX-12 item 8, D-1094): each with its lots, its own close, its own answers.
      legs: legs.map((leg) => ({
        trade_card_id: leg.id, volume_lots_hundredths: leg.volume_lots_hundredths, closed_at: legClosedAt(leg, input.settling),
        adherence: leg.plan_adherence, trigger: input.triggers.get(leg.id) ?? null,
      })),
      plan_card_id: trade.from_plan_card_id,
      day: result.day, closed_at: result.occurred_at,
      symbol: trade.symbol, direction: trade.direction, setup_id: trade.setup_id,
      mood: moodAfter(input.moods, result)?.mood ?? null,
      adherence: trade.plan_adherence,
      trigger: input.triggers.get(trade.id) ?? null,
      trigger_asked: asksTrigger(playKindOf(trade.setup_id), input.planAges.get(trade.id) ?? null),
    })
  }
  return facts.sort((a, b) => Date.parse(a.closed_at) - Date.parse(b.closed_at) || a.result_card_id.localeCompare(b.result_card_id))
}

/**
 * What is still unanswered at this result, in the dialog's order — «طبق پلن؟» and the trigger while ANY leg lacks its own
 * (UX-12 item 8, D-1094: a later leg left blank was never asked; now it is, until every leg holds one).
 */
export function missingOf(fact: AfterResultFact): AfterResultQuestion[] {
  return [
    ...(fact.mood === null ? ['mood' as const] : []),
    ...(fact.legs.some((leg) => leg.adherence === null) ? ['adherence' as const] : []),
    ...(fact.trigger_asked && fact.legs.some((leg) => leg.trigger === null) ? ['trigger' as const] : []),
  ]
}

/** **Today's closing results still missing an answer** — what the dialog and the strip ask; a past day asks nothing. */
export function pendingOf(facts: readonly AfterResultFact[], today: string | null): AfterResultFact[] {
  return today === null ? [] : facts.filter((fact) => fact.day === today && missingOf(fact).length > 0)
}
