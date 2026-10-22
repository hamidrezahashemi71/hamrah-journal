import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { DayEndFact, ExitsFact, MissedFact, PlanFactV9 } from '../../../shared/schemas/day-review.ts'
import { EXIT_WHYS, EXITS_BY_RULE, EXITS_EMOTIONAL, exitWhyOf } from '../../../shared/schemas/exit-why.ts'
import type { HypoOutcome } from '../../../shared/schemas/missed-facts.ts'
import { isPlan, type DayReviewInput } from './input.ts'

/**
 * **How the day closed** (GREEN-3, D-688): the setups he missed and what they would have done, the day's results by
 * why they were closed, and how he ended the day. Pure, like the rest of this folder; the day's own facts only.
 */

/**
 * «ستاپ‌های از دست‌رفته: ۲ — ۱ به هدف، ۱ نامعلوم» — the day's plans whose state is `missed`, with each verdict as it
 * stands. The state, not the column: a plan marked missed whose order later filled (or that he withdrew) is what it
 * became — the same reading the plans' row gives it, so one review never says both (`data-integrity-reviewer`, GREEN-3).
 */
export function missedFacts(input: Pick<DayReviewInput, 'cards'>, plans: readonly Pick<PlanFactV9, 'card_id' | 'state'>[]): MissedFact {
  const missed = new Set(plans.filter((row) => row.state === 'missed').map((row) => row.card_id))
  const rows = input.cards.filter((card) => isPlan(card) && card.missed_at !== null && missed.has(card.id)).map((card) => ({
    card_id: card.id, occurred_at: card.occurred_at, symbol: card.symbol, direction: card.direction,
    entry_type: card.entry_type, missed_at: card.missed_at ?? '', outcome: card.hypo_outcome,
  }))
  const count = (outcome: HypoOutcome | null): number => rows.filter((row) => row.outcome === outcome).length
  return {
    n: rows.length, target_n: count('TARGET'), stop_n: count('STOP'), neither_n: count('NEITHER'), ambiguous_n: count('AMBIGUOUS'), unread_n: count(null),
    rows,
  }
}

/** A result: the kind that settles another — asked of the registry, never by naming the kind. */
const isResult = (card: Pick<Card, 'kind'>): boolean => getCardKind(card.kind).settles !== null

/** The day's results by `exitWhyOf`; «خروج طبق قانون» and «خروج احساسی» as the owner's brief sums them. */
export function exitFacts(input: Pick<DayReviewInput, 'cards'>): ExitsFact {
  const reasons = input.cards.filter(isResult).map(exitWhyOf)
  const n = (reason: (typeof EXIT_WHYS)[number]): number => reasons.filter((one) => one === reason).length
  return {
    n: reasons.length,
    by_reason: EXIT_WHYS.flatMap((reason) => (n(reason) === 0 ? [] : [{ reason, n: n(reason) }])),
    unread_n: reasons.filter((one) => one === null).length,
    by_rule_n: EXITS_BY_RULE.reduce((sum, reason) => sum + n(reason), 0),
    emotional_n: EXITS_EMOTIONAL.reduce((sum, reason) => sum + n(reason), 0),
  }
}

/** «پایان روز» as he pressed it, or null. */
export function dayEndFact(input: Pick<DayReviewInput, 'dayEnd'>): DayEndFact {
  const end = input.dayEnd
  return end === null ? null : { ended_by: end.ended_by, at: end.ended_at, note: end.end_note }
}
