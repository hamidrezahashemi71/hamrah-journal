import { CARD_KIND_LIST, CARD_KINDS } from './index.ts'
import type { CardKindId } from './types.ts'

/** Whether a new card of this kind is refused while the day is paused — the registry's answer (PAUSE-1, D-1119). */
export function refusedWhilePaused(kind: CardKindId): boolean {
  return CARD_KINDS[kind].whilePaused === 'refused'
}

/** The kinds a pause shuts, in display order — what the page's doors read, never a kind named. */
export function kindsRefusedWhilePaused(): CardKindId[] {
  return CARD_KIND_LIST.filter((definition) => definition.whilePaused === 'refused').map((definition) => definition.id)
}
