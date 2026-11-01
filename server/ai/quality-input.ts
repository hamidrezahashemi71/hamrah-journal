import { contextAt } from '../../shared/day-context/alignment.ts'
import { PlanSourcesSchema } from '../../shared/schemas/plan-sources.ts'
import { At1rActionSchema, InvalidationKindSchema, Leg2ConditionSchema } from '../../shared/schemas/plan-rules.ts'
import { DirectionSchema } from '../../shared/schemas/primitives.ts'
import type { RevisionValue } from '../../shared/schemas/card-revision.ts'
import type { Db } from '../db/connection.ts'
import type { PlanAtSave, QualityPackInput } from '../domain/ai/quality-pack.ts'
import { labelledOf } from '../repository/ai-quality-labels.ts'
import { getContextProposal } from '../repository/context-proposals.ts'
import { listDayContexts } from '../repository/day-contexts.ts'
import { firstValuesOf, listPlansSavedBetween } from '../repository/day-plans.ts'
import { getInstrument } from '../repository/instruments.ts'
import { listSignalsOfDay } from '../repository/signals.ts'

/**
 * **What the blind quality call is asked about, read from the journal** (SIG-A engine, D-860) — the day's shadow signals
 * and #plans not labelled yet, each as it stood before entry: a signal as its row was kept, a plan as **he first saved
 * it** (its revision 0), never as it stands now — a stop moved after the fill, a grade changed after the loss, must not
 * reach the label. A plan with no revision 0 to read is left out, never guessed. `brokerOffsetMinutes` places a save on
 * the broker's clock, as the bars are.
 */
const str = (value: RevisionValue | undefined): string | null => (typeof value === 'string' ? value : null)
const num = (value: RevisionValue | undefined): number | null => (typeof value === 'number' && Number.isInteger(value) ? value : null)
const parsedOr = <T>(schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false } }, value: RevisionValue | undefined): T | null => {
  const parsed = schema.safeParse(value)
  return parsed.success ? parsed.data : null
}
const hhmm = (minute: number | null): string | null => (minute === null ? null : `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`)

export function qualityInput(db: Db, accountId: string, day: string, brokerOffsetMinutes: number): QualityPackInput {
  const labelled = labelledOf(db, accountId)
  const calls = listDayContexts(db, accountId, day)
  // The broker day as instants: its 00:00 on the broker's clock, less the broker's offset — saves in it, not `card.day`.
  const dayStart = Date.parse(`${day}T00:00:00Z`) / 1000 - brokerOffsetMinutes * 60
  const plans: PlanAtSave[] = listPlansSavedBetween(db, accountId, dayStart, dayStart + 86_400).filter((card) => !labelled.cards.has(card.id)).flatMap((card) => {
    const first = firstValuesOf(db, card.id)
    if (first === null) return []
    const value = (field: string): RevisionValue | undefined => first.values.get(field)
    const symbol = str(value('symbol'))
    const savedMs = Date.parse(first.at)
    const rule = parsedOr(InvalidationKindSchema, value('invalidation_kind'))
    const level = num(value('invalidation_level_scaled'))
    return [{
      card_id: card.id,
      written: Math.floor(savedMs / 1000) + brokerOffsetMinutes * 60,
      symbol,
      direction: parsedOr(DirectionSchema, value('direction')),
      price_scale: symbol === null ? null : (getInstrument(db, accountId, symbol)?.price_scale ?? null),
      entry_scaled: num(value('entry_price_scaled')),
      stop_scaled: num(value('stop_price_scaled')),
      target_scaled: num(value('target_price_scaled')),
      grade: str(value('grade')),
      entry_type: str(value('entry_type')),
      family: parsedOr(PlanSourcesSchema, value('plan_sources'))?.family ?? null,
      invalidation: rule === null || level === null ? null : { rule, level_scaled: level },
      at_1r: parsedOr(At1rActionSchema, value('at_1r_action')),
      leg2: parsedOr(Leg2ConditionSchema, value('leg2_condition')),
      exit_by: hhmm(num(value('exit_by_minute'))),
      context: contextAt(calls, savedMs)?.context ?? null,
    }]
  })
  return {
    day,
    proposal: getContextProposal(db, accountId, day),
    signals: listSignalsOfDay(db, accountId, day).filter((signal) => !labelled.signals.has(signal.id)),
    plans,
  }
}
