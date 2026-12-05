import type { Account } from '../../../shared/schemas/account.ts'

/**
 * **Which account «آمار» draws** (D-1162; the owner's word of 2026-12-06 (b)). Only open accounts are drawn.
 * - An address names one: that account — or `'unknown'` when none of his open accounts has that id (made in another tab
 *   after the list was read, archived, deleted, mistyped). The page then SAYS so and draws no figures: it used to fall back
 *   to his oldest account under that address, the title its only sign.
 * - No address: the sidebar's account (`last`), else the first open one, as before.
 * - The list not read yet: null, and nothing is decided — never "unknown" before the list is known.
 */
export function statsAccountOf(accounts: readonly Account[] | null, addressed: string | null, last: string | null): Account | 'unknown' | null {
  if (accounts === null) return null
  const listed = accounts.filter((account) => account.archived_at === null)
  if (addressed !== null) return listed.find((one) => one.id === addressed) ?? 'unknown'
  return listed.find((one) => one.id === last) ?? listed[0] ?? null
}
