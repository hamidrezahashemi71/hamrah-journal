import { getCardKind } from './index.ts'
import type { CardKindId } from './types.ts'

/**
 * **A card the journal made, still as it made it** (UI_DESIGN_SYSTEM §9 P5: "anything made automatically is a draft
 * until he touches it") — a kind the journal makes (`entry: 'automatic'`, the #live) with no save of his after its
 * birth. Its birth is revision 0, by the system; any later revision is his, since nothing else writes such a card. The
 * card says «پیش‌نویس», `day.md` "(draft)" — from this one rule. Derived, never stored (D-003).
 */
export function isUntouchedDraft(kind: CardKindId, editsAfterBirth: number): boolean {
  return getCardKind(kind).entry === 'automatic' && editsAfterBirth === 0
}
