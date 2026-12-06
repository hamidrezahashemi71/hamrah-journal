import type { Account } from '../../../shared/schemas/account.ts'

/**
 * **Which account a page draws, from the account its address names** (D-1162 for «آمار»; D-1171 for «تکمیل داده‌ها» and
 * Settings — the owner's word of 2026-12-06: a page sent to an account it does not know SAYS so, and draws nothing of
 * another). `archived`: whether the page lists his archived accounts too (`listed` — Settings' picker, after the open
 * ones) or draws open accounts only (`left-out` — «آمار» and «تکمیل داده‌ها»).
 * - An address names one: that account — or `'unknown'` when the page's list does not hold it (made in another tab after
 *   the list was read, archived where the page draws open ones only, deleted, mistyped). It used to fall back to the
 *   first open account under that address.
 * - No address: the sidebar's account (`last`), else the first open one, as before.
 * - The list not read yet: null, and nothing is decided — never "unknown" before the list is known.
 */
export function addressedAccountOf(accounts: readonly Account[] | null, addressed: string | null, last: string | null, archived: 'listed' | 'left-out'): Account | 'unknown' | null {
  if (accounts === null) return null
  const open = accounts.filter((one) => one.archived_at === null)
  const listed = archived === 'listed' ? [...open, ...accounts.filter((one) => one.archived_at !== null)] : open
  if (addressed !== null) return listed.find((one) => one.id === addressed) ?? 'unknown'
  return listed.find((one) => one.id === last) ?? open[0] ?? null
}
