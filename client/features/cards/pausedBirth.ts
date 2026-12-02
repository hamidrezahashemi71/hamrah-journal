import { use } from 'react'

import { refusedWhilePaused } from '../../../shared/card-kinds/while-paused.ts'
import type { CardKindDefinition } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useFormBirth, type FormBirth } from '../day-pause/index.ts'
import { CardFormSupplyContext } from './CardFormSupply.ts'

/**
 * **The plan form itself — the last door** (PAUSE-1 §2.3, D-1124): a NEW card of a kind a pause shuts (the registry's
 * `whilePaused`, never a kind named), on the account the form writes to. While the day is paused its action row says the
 * sentence and that his text is kept, «ذخیره» is `aria-disabled`, and a save — a click or the chord — writes nothing; a 409
 * `PAUSED` the page did not see coming (another tab, a pause begun while it was open) lands in the same line. Editing a card
 * that exists is not a birth: untouched.
 */
export function usePausedBirth(card: Card | undefined, definition: CardKindDefinition): FormBirth {
  const accountId = use(CardFormSupplyContext)?.accountId ?? null
  return useFormBirth(card === undefined && refusedWhilePaused(definition.id) ? accountId : null)
}
