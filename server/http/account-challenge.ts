import { challengeOf, type Challenge } from '../../shared/prop-challenge/challenge.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { firstPropBreach, listTradingDays } from '../repository/challenge-days.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'

/**
 * **An account's prop challenge, read once for the month header** (PROP-2, D-677) — composed here as `account-balance.ts`
 * composes the balance: the repository holds each query, `challenge.ts` the figures. Null while he has set no phase:
 * an account that is not a challenge has no tracker. `balanceMinor` is the one the month read already derived.
 */
export function challengeFor(db: Db, account: Pick<Account, 'id' | 'initial_balance_minor' | 'archived_at'>, balanceMinor: number): Challenge | null {
  const settings = getGuardSettings(db, account.id)
  if (settings.prop_phase === null) return null
  return challengeOf({
    phase: settings.prop_phase,
    target_bp: settings.prop_target_bp,
    min_days: settings.prop_min_trading_days,
    total_dd_bp: settings.prop_total_dd_max_bp,
    initial_minor: account.initial_balance_minor,
    balance_minor: balanceMinor,
    trading_days: listTradingDays(db, account.id),
    breach: firstPropBreach(db, account.id),
    archived: account.archived_at !== null,
  })
}
