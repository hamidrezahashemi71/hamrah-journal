import { getCardKind } from '../../../shared/card-kinds/index.ts'
import { IMAGE_LINE_LABELS, revisionFieldLabel } from '../../../shared/card-revisions/labels.ts'
import { valueText } from '../../../shared/card-revisions/values.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { LiveEvent } from '../../../shared/schemas/live-event.ts'
import type { Setup } from '../../../shared/schemas/setup.ts'
import { setupName } from './csv.ts'

/**
 * **A #live's event in `day.md`** (LIVE-1) — what his save changed on the trade, field by field, WITH its values: a #live
 * is that annotation, so its values are its content (D-607's no-values rule stays for the history lines, which are not).
 * Field names in Farsi, as the history writes them (owner's answer to FIELD-1E Q6), values as the card shows them
 * (`valueText`). A screenshot it pasted that he deleted since is named, since its file is gone. Where its trade is
 * filed on another day — a position held overnight — the line says which; on the same day the nesting says it.
 */
export function liveFacts(card: Card, event: LiveEvent | undefined, context: { readonly day: string; readonly setups: readonly Setup[]; readonly priceScaleOf: (symbol: string | null) => number | null }): string[] {
  if (event === undefined) return []
  const tradeKind = getCardKind(card.kind).liveOf ?? card.kind // the fields are its trade's
  const values = { priceScale: context.priceScaleOf(event.trade?.symbol ?? null), setupName: (id: string) => setupName(context.setups, id), language: 'fa' as const }
  return [
    ...(event.trade === null || event.trade.day === context.day ? [] : [`Of its trade of ${event.trade.day} ${event.trade.occurred_at.slice(11, 16)}`]),
    ...event.changes.map((change) => `${revisionFieldLabel(change.field, tradeKind, 'fa')}: ${valueText(change.field, change.from, values)} → ${valueText(change.field, change.to, values)}`),
    ...event.removed.map((image) => `${IMAGE_LINE_LABELS.removed.fa}${image.name === null ? '' : `: ${image.name}`}`),
  ]
}
