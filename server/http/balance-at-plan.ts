import { getCardKind } from '../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'
import type { Db } from '../db/connection.ts'
import * as accounts from '../repository/accounts.ts'
import { accountBalanceMinor } from './account-balance.ts'

/*
 * Lifted out of `app.ts` on 23A-2, when the day sync became the second place a card is created: two copies
 * of the denominator every risk percentage is read against would be two chances for them to disagree.
 */

/**
 * The account's derived balance, frozen onto a card at the moment it is created — or `null` for a
 * kind that carries no position (`PHASE2_PLAN_CARD_SPEC.md` Part 3 §14).
 *
 * **Whether to compute one is read off the registry**, not decided by a `switch (kind)`: a column
 * belongs to a kind exactly when that kind's payload schema declares it, which is the same rule
 * `CardSchema` applies to the row (D-015). A fifth kind that carries a position gets this with no
 * edit here; one that does not never pays for the query.
 *
 * Why store it at all, when D-003 says the balance is never stored: the two are different things.
 * D-003 forbids caching a value that is a function of *current* state. This freezes an **input**
 * that was current then — the denominator the risk percentage was chosen against. Recomputed
 * against today's balance, a 1% plan made at $10,000 reads 0.83% once the account reaches
 * $12,000: a figure that was never true and that nobody chose.
 *
 * A missing account returns null and lets the foreign key refuse the insert, rather than
 * inventing a second "no such account" path that would have to be kept in step with it.
 *
 * **A card the sync writes takes another figure** — the start of its own day when that day is past, the balance as the
 * same write leaves it otherwise (owner's ruling, day 23B-3): `withDenominators` in `server/domain/sync-plan.ts`.
 */
export function balanceAtPlan(db: Db, kind: CardKindId, accountId: string): number | null {
  if (!Object.hasOwn(getCardKind(kind).schema.shape, 'balance_at_plan_minor')) return null

  const account = accounts.getAccount(db, accountId)
  return account === null ? null : accountBalanceMinor(db, account)
}
