import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'

/**
 * **What a duplicate takes from its source** (PLAN-DUP-1, D-1116; the owner's ruling of 2026-11-25: every field) — every column
 * the kind's payload declares, less these, each for the reason beside it. A column the kind gains later is carried; the test
 * names every one of them in one list or the other, so that is a decision and never an accident.
 */
export const NOT_CARRIED = {
  // MetaTrader's: a duplicate was never sent, and no order or position is its own.
  mt5_ticket: 'its order state is empty', plan_source: 'its order state is empty',
  // Its press's alone. `trigger_required` IS carried: a duplicate of a prep plan waits for its own «تریگر زد».
  triggered_at: 'a stamp is its own press',
  missed_at: 'the mark is the missed press’s', hypo_outcome: 'the mark is the missed press’s', hypo_at: 'the mark is the missed press’s',
  // An either/or alternative is one of which only one is taken; a duplicate is a second part, not another alternative.
  scenario_group_id: 'it is no alternative', scenario_label: 'it is no alternative',
  // Frozen afresh by the create, as every new plan's: the balance of the moment it is made.
  balance_at_plan_minor: 'the server’s, at the create',
} as const

export interface DuplicateFacts {
  /** Closed without a trade: its «ساعت انقضا» is not carried, so he sets a fresh one. */
  readonly ended: boolean
  /** The card it was drawn from still lives in this account; else the link is not carried (its source keeps it). */
  readonly drawnFromLives: boolean
}

export function duplicateFieldsOf(source: Card, facts: DuplicateFacts): Record<string, unknown> {
  const declared = Object.keys(getCardKind(source.kind).schema.shape).filter((column) => !Object.hasOwn(NOT_CARRIED, column))
  return {
    ...Object.fromEntries(declared.map((column) => [column, source[column as keyof Card]])),
    ...(facts.drawnFromLives ? {} : { analysis_card_id: null }),
    ...(facts.ended ? { plan_expiry_broker_minute: null } : {}),
  }
}

/**
 * **The one quiet line of a duplicate made on another day** (his ruling of 2026-11-25 15:35: «تکثیر از P-…», instead of the
 * attach that cannot cross a day) — the last line of its text: no column may be added, and the text is what day.md, the
 * exports, a backup and his own edit carry. A plan's text is read by no gate. No reference, no line.
 */
export function withOriginLine(body: string, line: string | null): string {
  if (line === null) return body
  return body.trim() === '' ? line : `${body}\n${line}`
}
