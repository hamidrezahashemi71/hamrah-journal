import type { Account, AccountWithBalance } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { currentBalance } from '../domain/balance.ts'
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

/** Every account, each with its balance now (23B-1d) — what `#/accounts` lists, the same figure its month header shows. */
export function listAccountsWithBalance(db: Db): AccountWithBalance[] {
  return accounts.listAccounts(db).map((account) => ({ ...account, balance_minor: accountBalanceMinor(db, account) }))
}
