import { isAskedKind } from '../../../shared/after-result/asks.ts'
import type { CardKindId } from '../../../shared/card-kinds/index.ts'

/** What the routes read of a card to decide whether it may take an answer after a result. */
export interface AnsweredCard {
  readonly kind: CardKindId
  readonly mt5_ticket: string | null
  readonly mt5_position_ticket: string | null
  readonly leg_index: number | null
}

/**
 * **Why a card may not take «طبق پلن؟» or the trigger from the dialog after a result, or null** (HOUG-1, D-1024) — pure,
 * so the rule is a table of cases. The kind must be one a result settles (`ASKED_KINDS`, the registry's `settles`: the
 * #trade), and MetaTrader must hold it — a ticket behind it, the rule a closing result starts from
 * (`shared/after-result/closing.ts`): a trade he typed is never closed by a synced result, so it is never asked. **A
 * position is answered on its first leg**: a later leg whose leg 1 the journal holds live is refused
 * (`leg1Held`, data-integrity-reviewer's m2) — with its leg 1 in the bin, the later leg leads, as `closing.ts` reads it.
 * The mechanical player's trades are refused where every owner write to a card is (`refuseOwnerOnTwinCard`).
 */
export function afterResultRefusal(card: AnsweredCard, leg1Held: boolean): string | null {
  if (!isAskedKind(card.kind)) return 'this kind of card is never asked the questions after a result'
  if (card.mt5_ticket === null && card.mt5_position_ticket === null) return 'a trade MetaTrader does not hold is never asked the questions after a result'
  if (card.leg_index !== null && card.leg_index > 1 && leg1Held) return 'a position is answered on its first leg, not on a later one'
  return null
}
