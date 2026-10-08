import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import type { SyncWrite } from '../repository/card-batch.ts'
import { listBalanceAffectingCards } from '../repository/cards.ts'
import { balanceAtPlan } from './balance-at-plan.ts'

/**
 * **A card the sync writes onto a PAST day measures its risk against that day's starting balance** (owner's ruling,
 * day 23B-3; D-345's "kept for his ruling", now ruled). Never today's: a trade of 10-06 synced on 10-08 risked what
 * the account held when 10-06 began, not what it held after 10-07's losses.
 *
 * The writes are built first, each frozen at the balance now as a form save would be; this replaces the figure on every
 * card filed before `today`. The start is taken over **the journal as it will stand once this write lands**: the cards
 * already in it, each cost this write fills onto a card he typed (a blank only — R-a), and every card this write creates.
 * So "sync what's missing" writing a 10-05 `#result` and a 10-06 `#trade` in one confirm starts the trade after the
 * result. **A card of today** takes the balance now as the same write leaves it — what a form save made right after the
 * confirm would freeze, the 10-05 loss written beside it included (`data-integrity-reviewer`, 23B-3); with nothing else
 * in the write that is exactly `'now'`. A kind that carries no balance keeps its null.
 */
export function withPastDayDenominators(db: Db, accountId: string, writes: readonly SyncWrite[], today: string): SyncWrite[] {
  const creates = writes.flatMap((write) => ('create' in write ? [write.create] : []))
  if (!creates.some((card) => card.balance_at_plan_minor !== null)) return [...writes]

  const fills = new Map(writes.flatMap((write) => ('fill' in write ? [[write.fill.card_id, write.fill.values] as const] : [])))
  const journal = [...listBalanceAffectingCards(db, accountId).map((card) => withFilledBlanks(card, fills.get(card.id))), ...creates]

  return writes.map((write) => {
    if (!('create' in write) || write.create.balance_at_plan_minor === null) return write
    const card = write.create
    // Today's figure leaves the card itself out, as a form save does: it freezes the balance before its own card exists.
    const asOf = card.day < today ? { dayStart: card.day, journal } : { current: journal.filter((one) => one.id !== card.id) }
    return { create: { ...card, balance_at_plan_minor: balanceAtPlan(db, card.kind, accountId, asOf) } }
  })
}

/** The card as a link fill leaves it: each value lands only in a column that is still blank, as `fillBlanks` writes it. */
function withFilledBlanks(card: Card, values: Readonly<Record<string, string | number>> | undefined): Card {
  if (values === undefined) return card
  const blanks = Object.entries(values).filter(([column]) => (card as Record<string, unknown>)[column] === null)
  return { ...card, ...Object.fromEntries(blanks) }
}
