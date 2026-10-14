import type { Account, AccountWithBalance } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { currentBalance } from '../domain/balance.ts'
import { accountPerformance, type AccountPerformance } from '../domain/performance.ts'
import * as accounts from '../repository/accounts.ts'
import * as cards from '../repository/cards.ts'

/**
 * **An account's balance now — the one path every route reads it through** (day 23B-1d). The month header, the
 * accounts list and the balance a new card freezes (`balanceAtPlan`) all ask this, so `#/accounts` and the day view
 * cannot show two figures for one account. Derived every time from the registry's balance terms (R-b, D-332), stored
 * nowhere (D-003).
 */
export function accountBalanceMinor(db: Db, account: Pick<Account, 'id' | 'initial_balance_minor'>): number {
  return currentBalance(account.initial_balance_minor, cards.listBalanceAffectingCards(db, account.id))
}

/**
 * **The month header's change since the start and fall from the high** (HEADER-1, D-558) — over the same cards the
 * balance is read from, priced as P/L, so a deposit moves the balance and neither of these. Derived, stored nowhere.
 */
export function accountPerformanceOf(db: Db, account: Pick<Account, 'id' | 'initial_balance_minor' | 'opened_on'>): AccountPerformance {
  return accountPerformance(account.initial_balance_minor, cards.listBalanceAffectingCards(db, account.id), account.opened_on)
}

/** Every account, each with its balance now (23B-1d) — what `#/accounts` lists, the same figure its month header shows. */
export function listAccountsWithBalance(db: Db): AccountWithBalance[] {
  return accounts.listAccounts(db).map((account) => ({ ...account, balance_minor: accountBalanceMinor(db, account) }))
}
