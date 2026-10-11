import { kindFilledFrom } from './card-kinds/index.ts'
import { linkCandidates } from './card-kinds/link.ts'
import type { CardKindId } from './card-kinds/types.ts'
import type { TradeFill } from './trade-fill.ts'

/**
 * **Which `#plan` a deal belongs to — the list-level question**, where `trade-fill.ts` answers the row-level one.
 * The file once also turned a whole reading into the fill panel's offers (21C); that went with the panel (SYNC-1,
 * D-442), and the day sync asks its rows of `tradeFillFor` itself (`shared/day-sync/propose.ts`).
 */

/** Just enough of a card to be a deal's plan: its kind, and the ticket it was filled from. */
export interface LinkableCard {
  readonly id: string
  readonly kind: CardKindId
  readonly mt5_ticket: string | null
}

/**
 * **The plan a deal belongs to, matched on the DEAL's OWN FIELDS** — never on MetaTrader's numbering.
 *
 * A deal states both the order that produced it (`order`) and the position it belongs to
 * (`position_id`), so each kind of plan ticket is matched against the field that names the same thing:
 *
 *     a plan holding POSITION:<n>  ->  the deal whose position_id is n
 *     a plan holding ORDER:<n>     ->  the deal whose order is n
 *
 * In MT5 a position's identifier is normally the opening order's ticket, which would make one comparison
 * do for both — and D-233 declined to depend on that, measured it to be true on his terminal anyway, and
 * this is what lets the code not care. Nothing here splits a stored ticket apart to guess a namespace.
 *
 * **Candidates are the live plans the caller passes.** The day sync (23A-2) passes every live plan in the account
 * that holds a ticket, so a plan from yesterday's pending order is found. Named rather than hidden.
 */
export function planForDeal<T extends LinkableCard>(
  fill: Pick<TradeFill, 'position_id' | 'order'>,
  cards: readonly T[],
): T | null {
  const byPosition = `POSITION:${String(fill.position_id)}`
  const byOrder = `ORDER:${String(fill.order)}`

  /**
   * **Which cards could be the plan is the REGISTRY's answer, asked rather than compared** (rule 7).
   *
   * The first draft of this function wrote `card.kind === 'PLAN'` and was refused twice over — by
   * `no-kind-literals.test.ts` for the literal, and by the ESLint rule for branching on a kind outside
   * `shared/card-kinds/` at all, even against a value read from the registry. Both were right, and
   * `linkCandidates` is where the comparison legally lives. It reads `linkedFrom` — the same field
   * `planLinkRefusal` enforces the link against — so what is offered and what is permitted agree.
   */
  const filled = kindFilledFrom('DEAL', 'opening')
  if (filled === null) return null

  return (
    linkCandidates(cards, filled.id).find(
      (card) => card.mt5_ticket === byPosition || card.mt5_ticket === byOrder,
    ) ?? null
  )
}

