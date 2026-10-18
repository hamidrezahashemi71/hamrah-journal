import { CARD_KINDS } from './index.ts'
import type { CardKindId } from './types.ts'

/** Whether a card of this kind can carry a reminder — the registry's answer (FIELD-1C, D-587); only a #note today. */
export function offersReminder(kind: CardKindId): boolean {
  return CARD_KINDS[kind].reminder === 'offered'
}
