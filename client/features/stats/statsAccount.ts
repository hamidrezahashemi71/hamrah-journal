import type { Account } from '../../../shared/schemas/account.ts'
import { addressedAccountOf } from '../accounts/index.ts'

/**
 * **Which account «آمار» draws** (D-1162; the owner's word of 2026-12-06 (b)). Only open accounts are drawn.
 * - An address names one: that account — or `'unknown'` when none of his open accounts has that id (made in another tab
 *   after the list was read, archived, deleted, mistyped). The page then SAYS so and draws no figures: it used to fall back
 *   to his oldest account under that address, the title its only sign.
 * - No address: the sidebar's account (`last`), else the first open one, as before.
 * - The list not read yet: null, and nothing is decided — never "unknown" before the list is known.
 *
 * The one rule of `accounts`' door since D-1171 («تکمیل داده‌ها» and Settings read it too), open accounts only.
 */
export function statsAccountOf(accounts: readonly Account[] | null, addressed: string | null, last: string | null): Account | 'unknown' | null {
  return addressedAccountOf(accounts, addressed, last, 'left-out')
}
