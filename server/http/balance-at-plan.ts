import { getCardKind } from '../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'
import type { Db } from '../db/connection.ts'
import { balanceAtDayStart, currentBalance, type DayLossInput } from '../domain/balance.ts'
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
 */
export function balanceAtPlan(db: Db, kind: CardKindId, accountId: string, asOf: BalanceAsOf = 'now'): number | null {
  if (!Object.hasOwn(getCardKind(kind).schema.shape, 'balance_at_plan_minor')) return null

  const account = accounts.getAccount(db, accountId)
  if (account === null) return null

  if (asOf === 'now') return accountBalanceMinor(db, account)
  if ('current' in asOf) return currentBalance(account.initial_balance_minor, asOf.current)
  return balanceAtDayStart(account.initial_balance_minor, asOf.journal, asOf.dayStart)
}

/**
 * **Which balance a new card's risk is measured against** (owner's ruling, day 23B-3). `'now'` for a card he is
 * writing — the form showed its percentage against that figure. **The start of a past day** for a card the sync writes
 * onto one: a trade of 10-06 synced on 10-08 risked 10-06's money, never what the account held after 10-07's losses
 * (D-345's "kept for his ruling"). The same start the daily-loss limit divides by (`balanceAtDayStart`).
 *
 * `journal` is the account's balance-moving cards **as they will stand once the write lands** — the caller's to give,
 * because only it knows what the same write adds: "sync what's missing" writes a 10-05 result and a 10-06 trade in one
 * transaction, and the trade's start must count the result (and any cost the same write fills onto a card he typed).
 */
export type BalanceAsOf =
  | 'now'
  | { readonly dayStart: string; readonly journal: readonly DayLossInput[] }
  /**
   * The balance now **as the same write leaves it** — for a card of today the sync writes beside others: what a form save
   * made right after the confirm would freeze (`data-integrity-reviewer`, 23B-3).
   */
  | { readonly current: readonly DayLossInput[] }
