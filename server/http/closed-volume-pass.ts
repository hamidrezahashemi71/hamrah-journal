import type { Account } from '../../shared/schemas/account.ts'
import { sideOfDeal, type Deal } from '../../shared/schemas/deal.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { fillClosedVolumes } from '../repository/card-closed-volume.ts'

/**
 * **A `#result` already in the journal takes how much its deal closed, from any sync that reads that deal again**
 * (UX-5, D-498) — the day sync and "sync what's missing", on the read that opens the panel and after a confirm.
 *
 * This is the blank-only fill 0024's three facts never had in the sync: their one-time backfill is gone (D-497), so a
 * result written before 0028 would otherwise never learn its volume. It needs no confirm because it is not his to
 * decide — it is the broker's own figure for a deal the card already names by ticket, written once into a blank, as
 * the measured clock is recorded by the same read (`record-clock.ts`). Opening "sync what's missing" fills them all.
 *
 * **It never fails what called it**, and it writes only onto the account bound to the login the deals were read
 * from — `excursion-pass.ts`'s two rules. Not money: nothing here is worth refusing a sync over.
 */
export function fillClosedVolumesOf(
  db: Db,
  account: Pick<Account, 'id' | 'mt5_account_number'>,
  read: { readonly login: number; readonly deals: readonly Deal[] },
  now: Date,
  report: (cause: unknown) => void = console.error,
): number {
  if (account.mt5_account_number !== read.login) return 0
  try {
    const fills = read.deals
      .filter((deal) => sideOfDeal(deal.entry) === 'closing')
      .map((deal) => ({ ticket: deal.ticket, closed_volume_lots_hundredths: deal.volume_lots_hundredths }))
    return fills.length === 0 ? 0 : fillClosedVolumes(db, account.id, fills, nowIsoWithOffset(now), { by: 'sync' })
  } catch (cause: unknown) {
    report(cause)
    return 0
  }
}
