import { COPY_ORIGIN_COLUMNS } from '../schemas/card-authorship.ts'
import { CARD_KINDS } from './index.ts'
import type { CardKindId } from './types.ts'

/**
 * **What may be copied, and what a copy carries** (UX-4, D-469) — both read off the registry, so the copy button, the
 * paste route and the service behind it name no kind and no column.
 */

/** Whether a card of this kind has a copy button, and whether the route takes it. */
export function isCopyable(kind: CardKindId): boolean {
  return CARD_KINDS[kind].copy === 'whole'
}

/**
 * **The columns a copy takes from its source: the kind's own payload, as its schema declares it** — his words, his
 * timeframe, who wrote it — less the two that say where a card was copied *from*, which the paste writes afresh.
 *
 * Everything else about the new card is the server's to give (its id, account, day, instant, place in the day), and
 * every column the kind does not declare is null by `CardSchema`'s own rule. A copyable kind declares no money, link
 * or ticket (`index.test.ts`), so none can ride along.
 */
export function copyPayloadOf(card: { kind: CardKindId } & Record<string, unknown>): Record<string, unknown> {
  const origin: readonly string[] = COPY_ORIGIN_COLUMNS
  const declared = Object.keys(CARD_KINDS[card.kind].schema.shape).filter((column) => !origin.includes(column))
  return Object.fromEntries(declared.map((column) => [column, card[column]]))
}
