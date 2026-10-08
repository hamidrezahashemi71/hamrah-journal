import { getCardKind } from '../card-kinds/index.ts'
import type { Card } from '../schemas/card.ts'
import { BLANK_FILL_COLUMNS, type BlankFillColumn, type LinkFill, type SyncRow } from './proposal.ts'

/**
 * **What linking a sync row to the card he typed would fill, and what it would keep** (day 23B-1, R-a, D-311,
 * D-323). Pure.
 *
 * A column is in play only when the row's kind declares it — asked of the registry's own schema, so this file
 * names no kind (rule 7) — and when the broker has a value for it. Then:
 *
 * - his card holds nothing there → it **fills**;
 * - his card holds the same value → nothing to say;
 * - his card holds a different value → it **keeps** his, and names it. A value he typed is never replaced.
 *
 * The plan link's broker value is the row's plan: a live card's id, or a plan row of this same sync whose id
 * exists only once the apply has written it — so a typed link beside one of those is kept, never compared.
 */
export function linkFillFor(row: Pick<SyncRow, 'kind' | 'columns' | 'plan'>, typed: Card): LinkFill {
  const declared = getCardKind(row.kind).schema.shape
  const fills: BlankFillColumn[] = []
  const keeps: { column: BlankFillColumn; typed: string | number }[] = []

  for (const column of BLANK_FILL_COLUMNS) {
    if (!(column in declared)) continue
    const broker = brokerValue(row, column)
    if (broker === null) continue
    const held = typed[column]
    if (held === null) fills.push(column)
    else if (held !== broker) keeps.push({ column, typed: held })
  }
  return { fills, keeps }
}

/** The broker's side of one column, or null when the sync has nothing to put there. */
function brokerValue(row: Pick<SyncRow, 'columns' | 'plan'>, column: BlankFillColumn): string | number | null {
  if (column === 'from_plan_card_id') {
    if (row.plan === null) return null
    return 'card_id' in row.plan ? row.plan.card_id : `row:${row.plan.row_ticket}`
  }
  return row.columns[column] ?? null
}
