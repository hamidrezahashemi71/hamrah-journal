import { CARD_KINDS } from './index.ts'
import type { CardKindId } from './types.ts'

/** Whether a card of this kind is duplicated in one press — the registry's answer (PLAN-DUP-1, D-1116). */
export function isDuplicable(kind: CardKindId): boolean {
  return CARD_KINDS[kind].duplicate === 'one-press'
}
