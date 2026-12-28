import type { CardKindId } from '../card-kinds/types.ts'
import type { BulkReason } from '../schemas/play-bulk.ts'
import { type BulkBook, type BulkCard, type BulkGroup, followsLegOne, moveOf } from './groups.ts'

/**
 * **What a bulk change never touches, and why** (SETUP-BULK-1, D-1189; the plan's §2.3, its order) — pure.
 *
 * A pasted code is judged first on its own card; then each group as a whole: **one card that may not move keeps its whole group**,
 * for a plan is never split from its trades nor a leg from its position. Whether an order of a plan may be in MetaTrader is the
 * executor's own answer, asked by the caller (`MayHoldOrder`) and only of a group nothing earlier refused.
 */

/** A pasted code's card, wherever it lies — another account's and the bin's too. */
export interface PastedCard {
  readonly ref: string
  readonly card_id: string
  readonly account_id: string
  readonly account_name: string
  readonly kind: CardKindId
  readonly binned: boolean
  /** Its kind carries a play — the registry's answer. */
  readonly carries: boolean
}

export function refusePasted(card: PastedCard | undefined, accountId: string): BulkReason | null {
  if (card === undefined) return { code: 'NOT_FOUND' }
  if (card.account_id !== accountId) return { code: 'OTHER_ACCOUNT', account: card.account_name }
  if (!card.carries) return { code: 'NO_PLAY', kind: card.kind }
  return card.binned ? { code: 'BINNED' } : null
}

/**
 * S7's keys that say no order of the JOURNAL's for a plan is or may be in MetaTrader (`shared/executor/plan-orders.ts`): never sent, sent and over,
 * filled — and what S7 says only once the plan's own orders are known to be over: another scenario's order, live, filled or not
 * read yet, and what his own hand placed: «دستی گذاشتم» on it or on an alternative, or the ticket its card holds (D-1273, D-1274; such
 * an order may well be live, but it is not the journal's, and never held a change of play back). An allow-list: a key this does not know, and no answer at all (no reader, a plan it cannot read), is "may be".
 */
const NOTHING_LIVE: ReadonlySet<string> = new Set(['no-live', 'resend', 'plan-filled', 'sibling-live', 'sibling-filled', 'sibling-unread', 'sibling-by-hand', 'ticketed', 'by-hand'])
export const mayHoldOrder = (ownOrdersKey: string | null): boolean => ownOrdersKey === null || !NOTHING_LIVE.has(ownOrdersKey)

/** Whether an order of this plan is, or may be, in MetaTrader. */
export type MayHoldOrder = (planId: string) => boolean

export interface GroupFacts {
  readonly book: BulkBook
  readonly target: string
  /** The mechanical player's account: none of its cards is his to write (SIM-4). */
  readonly twin: boolean
  readonly mayHoldOrder: MayHoldOrder
}

/** Each refused card's reason, by id, or null when the whole group may move. The cards in the bin are not in it: they are drawn nowhere. */
export function refuseGroup(group: BulkGroup, { book, target, twin, mayHoldOrder: held }: GroupFacts): ReadonlyMap<string, BulkReason> | null {
  const cards = group.map((member) => member.card)
  const live = cards.filter((card) => !card.binned)
  const all = (reason: BulkReason): ReadonlyMap<string, BulkReason> => new Map(live.map((card) => [card.id, reason]))

  // A card in the bin comes back whole, with its own play or with none: left behind, it would split its pair on that day. Only
  // a later leg that follows a live leg 1 comes back reading what the group reads.
  const binned = cards.find((card) => card.binned && card.setup_id !== target && !followsLegOne(book, card))
  if (binned !== undefined) return all({ code: 'BINNED_MEMBER', ref: binned.ref })

  const plans = live.filter((card) => !card.trade)
  const changes = (card: BulkCard): boolean => moveOf(book, card, target).changes
  const tests: readonly (() => readonly (readonly [BulkCard, BulkReason])[])[] = [
    // Every live plan of the group, pasted or brought: one whose only trade is in the bin is an open plan again.
    () => plans.filter((plan) => changes(plan) && !book.tradesOf(plan).some((trade) => !trade.binned)).map((plan) => [plan, { code: 'NO_TRADE' }]),
    () => live.filter((card) => card.open).map((card) => [card, { code: 'OPEN' }]),
    () => plans.filter((plan) => held(plan.id)).map((plan) => [plan, { code: 'ORDER' }]),
    () => live.filter((card) => card.answers && changes(card)).map((card) => [card, { code: 'CHECKLIST', setup_id: moveOf(book, card, target).from }]),
    () => (twin ? live.map((card) => [card, { code: 'TWIN' }] as const) : []),
  ]
  for (const test of tests) {
    const culprits = test()
    const [first] = culprits
    if (first !== undefined) return new Map([...all({ code: 'GROUP', ref: first[0].ref }), ...culprits.map(([card, reason]) => [card.id, reason] as const)])
  }
  return null
}
