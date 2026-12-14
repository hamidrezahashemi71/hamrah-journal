import type { Card } from '../../../shared/schemas/card.ts'
import type { Setup } from '../../../shared/schemas/setup.ts'
import { setupName } from './csv.ts'

/**
 * **A card's play in `day.md`** — its own, by name and version; nothing for a card that names none (a later leg of a
 * pyramid follows leg 1, whose section says it). Under it, only when true, that the play was named after the trade had
 * closed (SETUP-BULK-1, D-1187): an AI reading the day must not take it for a play chosen before the trade.
 */
export function playLines(card: Card, { setups, namedAfterClose }: { readonly setups: readonly Setup[]; readonly namedAfterClose: ReadonlySet<string> }): string[] {
  if (card.setup_id === null) return []
  return [`Setup: ${setupName(setups, card.setup_id)}`, ...(namedAfterClose.has(card.id) ? ['Setup named after the close.'] : [])]
}
