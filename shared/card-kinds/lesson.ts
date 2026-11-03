import { CARD_KINDS } from './index.ts'
import type { CardKindId } from './types.ts'

/** Whether a card of this kind offers «تبدیل به درس» — the registry's answer (MENTOR-1A, D-918). */
export function offersLesson(kind: CardKindId): boolean {
  return CARD_KINDS[kind].lesson === 'offered'
}
