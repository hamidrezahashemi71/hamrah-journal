import type { Account } from '../../../shared/schemas/account.ts'
import { addressedAccountOf } from '../accounts/index.ts'

/** **Which account «تکمیل داده‌ها» draws**: open accounts only, as «آمار» (D-1162) — the page it is reached from. */
export function completionAccountOf(accounts: readonly Account[] | null, addressed: string | null, last: string | null): Account | 'unknown' | null {
  return addressedAccountOf(accounts, addressed, last, 'left-out')
}
