import type { TrackedField } from '../../shared/card-revisions/fields.ts'
import { contextAt, referenceCalls } from '../../shared/day-context/alignment.ts'
import { DirectionSchema } from '../../shared/schemas/primitives.ts'
import type { RevisionValue } from '../../shared/schemas/card-revision.ts'
import type { Db } from '../db/connection.ts'
import type { PlanAtSave, QualityPackInput } from '../domain/ai/quality-pack.ts'
import { labelledOf } from '../repository/ai-quality-labels.ts'
import { getContextProposal } from '../repository/context-proposals.ts'
import { listDayContexts } from '../repository/day-contexts.ts'
import { firstValuesOf, listPlansSavedBetween } from '../repository/day-plans.ts'
import { getInstrument } from '../repository/instruments.ts'
import { invalidationAsSaved } from '../repository/plan-levels.ts'
import { listSignalsOfDay } from '../repository/signals.ts'

/**
 * **What the blind quality call is asked about, read from the journal** (SIG-A engine, D-860) — the day's shadow signals
 * and #plans not labelled yet, each as it stood before entry: a signal as its row was kept, a plan as **he first saved
 * it** (its revision 0), never as it stands now — a stop moved after the fill, a grade changed after the loss, must not
 * reach the label. A plan with no revision 0 to read is left out, never guessed. `brokerOffsetMinutes` places a save on
 * the broker's clock, as the bars are.
 *
 * **What «ساخت #plan» wrote with it is read from its row** (D-932): `plan_sources` and the five rule columns are written
 * once, by the create, and never tracked (`UNTRACKED_FIELDS`), so revision 0 never holds them — the row's value is the
 * value as first saved, as no UPDATE writes them (`NEVER_UPDATED`). A side or symbol change after the save clears all six
 * (`clearBuild`): then nothing is left to say of them, and they are absent, never reconstructed. `value` takes a tracked
 * column only, so an untracked one cannot be read from revision 0 again. **The invalidation is his to edit since
 * PLAN-CANCEL-1A** (D-1043) and no longer cleared by a side change: it is read as first saved, from its history
 * (`invalidationAsSaved`).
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
    const value = (field: TrackedField): RevisionValue | undefined => first.values.get(field)
    const symbol = str(value('symbol'))
    const savedMs = Date.parse(first.at)
    return [{
      card_id: card.id,
      written: Math.floor(savedMs / 1000) + brokerOffsetMinutes * 60,
      symbol,
      direction: parsedOr(DirectionSchema, value('direction')),
      price_scale: symbol === null ? null : (getInstrument(db, accountId, symbol)?.price_scale ?? null),
      entry_scaled: num(value('entry_price_scaled')),
      stop_scaled: num(value('stop_price_scaled')),
      target_scaled: num(value('target_price_scaled')),
      target2_scaled: num(value('target2_price_scaled')),
      grade: str(value('grade')),
      entry_type: str(value('entry_type')),
      family: card.plan_sources?.family ?? null,
      // His to edit since PLAN-CANCEL-1A: read as first saved, from its history — never an invalidation moved after the fill.
      invalidation: invalidationAsSaved(db, card),
      at_1r: card.at_1r_action,
      leg2: card.leg2_condition,
      exit_by: hhmm(card.exit_by_minute),
      // A prep level's plan was graded on the day's reference (UX-10B, D-1019): the pack must not contradict its grade.
      context: contextAt(card.trigger_required === 1 ? referenceCalls(calls) : calls, savedMs)?.context ?? null,
    }]
  })
  return {
    day,
    proposal: getContextProposal(db, accountId, day),
    signals: listSignalsOfDay(db, accountId, day).filter((signal) => !labelled.signals.has(signal.id)),
    plans,
  }
}
