import { isClosable } from '../card-kinds/link.ts'
import type { MeasurementIssue } from './backup-clock.ts'
import type { Card } from './card.ts'
import type { PlanClosure } from './plan-closure.ts'

/**
 * **What `journal.json`'s plan closures must satisfy before a restore touches anything** (day 23B-5, D-359) — the rules a
 * CHECK cannot read off another table, refused here as sentences, before any image file is copied:
 *
 * - **its card is in the file**, and **is a plan** (the registry's `isClosable`, no kind named);
 * - **one closure per plan**, and **one id once** — the table's UNIQUE and PRIMARY KEY;
 * - **a broker closure is about the order its plan holds** — `insertBrokerClosure`'s rule, so a restore cannot put
 *   back evidence the journal would never have written.
 */
export function closureIssues(rows: readonly PlanClosure[], cards: readonly Card[]): MeasurementIssue[] {
  const byId = new Map(cards.map((card) => [card.id, card]))
  const ids = new Set<string>()
  const closed = new Set<string>()
  return rows.flatMap((row, index): MeasurementIssue[] => {
    const issues: MeasurementIssue[] = []
    const at = (field: string) => ['plan_closures', index, field]
    if (ids.has(row.id)) issues.push({ path: at('id'), message: `the closure ${row.id} is in this backup twice — this backup is damaged` })
    if (closed.has(row.card_id)) issues.push({ path: at('card_id'), message: `the plan ${row.card_id} is closed twice in this backup — this backup is damaged` })
    ids.add(row.id)
    closed.add(row.card_id)

    const card = byId.get(row.card_id)
    if (card === undefined) return [...issues, { path: at('card_id'), message: `a closure belongs to the card ${row.card_id}, which is not in this backup` }]
    if (!isClosable(card.kind)) issues.push({ path: at('card_id'), message: `a closure belongs to ${row.card_id}, which is not a plan` })
    if (row.source === 'BROKER' && card.mt5_ticket !== row.order_ticket) {
      issues.push({ path: at('order_ticket'), message: `the plan ${row.card_id} holds ${card.mt5_ticket ?? 'no ticket'}, not ${row.order_ticket}` })
    }
    return issues
  })
}
