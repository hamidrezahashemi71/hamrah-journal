import { isAskedKind } from '../../../shared/after-result/asks.ts'
import type { CardKindId } from '../../../shared/card-kinds/index.ts'
import { TOGETHER_MAX } from '../../../shared/schemas/entry-trigger.ts'

/** What the routes read of a card to decide whether it may take an answer after a result. */
export interface AnsweredCard {
  readonly kind: CardKindId
  readonly mt5_ticket: string | null
  readonly mt5_position_ticket: string | null
}

/**
 * **Why a card may not take «طبق پلن؟» or the trigger from the dialog after a result, or null** (HOUG-1, D-1024) — pure,
 * so the rule is a table of cases. The kind must be one a result settles (`ASKED_KINDS`, the registry's `settles`: the
 * #trade), and MetaTrader must hold it — a ticket behind it, the rule a closing result starts from
 * (`shared/after-result/closing.ts`): a trade he typed is never closed by a synced result, so it is never asked. The
 * mechanical player's trades are refused where every owner write to a card is (`refuseOwnerOnTwinCard`).
 *
 * **Every leg takes its own answer** (UX-12 item 8, D-1094): HOUG-1 answered a position on its first leg and refused a
 * later one (data-integrity-reviewer's m2) — so a pyramid's later legs kept «طبق پلن؟ —» for ever, never asked and never
 * written (his 2026-11-23 legs 1 and 2 of `DEAL:360012132`). The dialog now writes each answer to every leg of the
 * trades that closed together, and «جدا پاسخ می‌دهم» to one; the later-leg refusal is gone.
 */
export function afterResultRefusal(card: AnsweredCard): string | null {
  if (!isAskedKind(card.kind)) return 'this kind of card is never asked the questions after a result'
  if (card.mt5_ticket === null && card.mt5_position_ticket === null) return 'a trade MetaTrader does not hold is never asked the questions after a result'
  return null
}

/** What ties trades into one group: the position (`pyramid_id`, else the ticket — `closing.ts`'s key) and the plan. */
interface Joinable {
  readonly id: string
  readonly pyramid_id: string | null
  readonly mt5_ticket: string | null
  readonly from_plan_card_id: string | null
}

/** Trades answered together, as the route read them: the path's card first, then `together`; null where none is live. */
export type AnsweredGroup = readonly ((AnsweredCard & Joinable & { readonly account_id: string }) | null)[]

const positionOf = (card: Joinable): string => card.pyramid_id ?? card.mt5_ticket ?? card.id
const joined = (a: Joinable, b: Joinable): boolean =>
  positionOf(a) === positionOf(b) || (a.from_plan_card_id !== null && a.from_plan_card_id === b.from_plan_card_id)

/**
 * **Whether they are one group** — every card reached from the first through a shared position or a shared plan
 * (data-integrity-reviewer's note on UX-12 item 8): a trigger row is written once and never changed (0076), so a list
 * naming a trade of another plan is refused rather than trusted to the page.
 */
function oneGroup(cards: readonly Joinable[]): boolean {
  const reached = new Set<Joinable>(cards.slice(0, 1))
  let grew = true
  while (grew) {
    grew = false
    for (const card of cards) {
      if (reached.has(card) || ![...reached].some((one) => joined(one, card))) continue
      reached.add(card)
      grew = true
    }
  }
  return reached.size === new Set(cards).size
}

/** At most 20 answered together — the path's card and `TOGETHER_MAX` others: one plan's or one pyramid's, never a day's. */
export const GROUP_MAX = TOGETHER_MAX + 1

/**
 * **Why trades answered together may not take one answer, or null — all or none** (UX-12 item 8, D-1094). Judged whole
 * before anything is written: a card not in the journal (none, or in the bin), a card of another account than the first,
 * any card `afterResultRefusal` refuses, or a card joined to the others by neither a position nor a plan refuses the
 * whole group, and the route writes nothing. `'not found'` only when the path's own card is missing — the route's 404.
 */
export function groupRefusal(group: AnsweredGroup): string | null {
  const [first] = group
  if (first === undefined || first === null) return 'not found'
  if (group.length > GROUP_MAX) return `at most ${String(GROUP_MAX)} trades are answered together`
  const cards: (AnsweredCard & Joinable)[] = []
  for (const card of group) {
    if (card === null) return 'a trade answered together is not in the journal'
    if (card.account_id !== first.account_id) return 'trades answered together are of one account'
    const refused = afterResultRefusal(card)
    if (refused !== null) return refused
    cards.push(card)
  }
  return oneGroup(cards) ? null : 'trades answered together are one pyramid or one plan'
}
