import type { Account } from '../../shared/schemas/account.ts'
import { monthOf } from '../features/journal/month.ts'
import type { ReadableStorage, WritableStorage } from './language.ts'
import type { Route } from './routes.ts'

/**
 * **Where an empty hash lands: the account he used last** (UX-1 item 4, D-365). It always opened the first account
 * ever created — the old Alpari 53080421, closed by its broker — so every start began with a switch.
 *
 * **Where it lives: `localStorage`**, beside the theme and the language, for D-145's reasons: which account he looked at
 * last is a UI preference, not journal data — no row, no migration, nothing in a backup. Clearing site data loses it and
 * the app lands on the first account again, which touches nothing he wrote. Every access is wrapped: touching
 * `window.localStorage` throws in a private window.
 */

export const LAST_ACCOUNT_STORAGE_KEY = 'hamrah.lastAccount'

export function readLastAccount(storage: () => ReadableStorage): string | null {
  try {
    const stored = storage().getItem(LAST_ACCOUNT_STORAGE_KEY)
    return stored === null || stored === '' ? null : stored
  } catch {
    return null
  }
}

/** Remember the account on screen. Silent when the browser refuses: losing it costs a click, never data. */
export function writeLastAccount(storage: () => WritableStorage, accountId: string): void {
  try {
    storage().setItem(LAST_ACCOUNT_STORAGE_KEY, accountId)
  } catch {
    // A private window or blocked site data: the next start lands on the first account, as before.
  }
}

/**
 * The account to land on: the last one used, if it still exists and is not archived; otherwise the first on the list
 * (the oldest not archived); otherwise none — the accounts screen. An archived account is never landed on, even if it
 * was the last one used: he put it away (D-366).
 */
export function landingAccount(accounts: readonly Account[], lastId: string | null): Account | null {
  const listed = accounts.filter((account) => account.archived_at === null)
  return listed.find((account) => account.id === lastId) ?? listed[0] ?? null
}

/**
 * **The journal, as an address**: the landing account's `today`, else the accounts screen — where an empty hash lands,
 * and where the back icon goes when this tab has no step inside the app to go back to (UX-10A item 5, D-1015).
 */
export function landingRoute(accounts: readonly Account[], lastId: string | null, today: string): Route {
  const landing = landingAccount(accounts, lastId)
  return landing === null ? { name: 'accounts' } : { name: 'month', accountId: landing.id, month: monthOf(today), day: today }
}
