import { CARD_KIND_LIST, CARD_KINDS } from './index.ts'
import type { CardKindId } from './types.ts'

/** Whether a card of this kind can be made under another from that card — the registry's answer (UX-12 item 7, D-1115). */
export function isMadeUnder(kind: CardKindId): boolean {
  return CARD_KINDS[kind].madeUnder === 'offered'
}

/** The kinds a card's menu offers to make under it, in display order. */
export function kindsMadeUnder(): CardKindId[] {
  return CARD_KIND_LIST.filter((definition) => definition.madeUnder === 'offered').map((definition) => definition.id)
}
