import type { Account } from '../../shared/schemas/account.ts'
import type { DayOrder } from '../../shared/schemas/day-order.ts'
import { sideOfDeal, type Deal } from '../../shared/schemas/deal.ts'
import { orderTypesOfRead } from '../../shared/schemas/order-type.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { fillOrderTypes, type OrderTypeFill } from '../repository/card-order-type.ts'

/**
 * **A `#trade` already in the journal takes how its opening order was placed, from any sync that reads that deal
 * again** (GREEN-4, 0069, D-983) — the day sync's read (its preview and its confirm) and the history read of "sync
 * what's missing", which the reconciliation badge also makes when the two balances differ: his reads, never a timer or
 * the tick. The closed-volume pass's two rules (`closed-volume-pass.ts`, D-498), but called **before the journal's
 * facts are read**, as the measured clock is: after them, the fill moved a linked trade's `updated_at` between the
 * preview and the confirm, and the confirm met another fingerprint.
 *
 * The owner's plan-mode ruling of 2026-11-13: past trades are filled from the terminal's history — the read of a past
 * day returns that day's opening orders with their types, and "sync what's missing" reads every day since the account
 * opened. No confirm: it is the broker's word for an order the card's own deal names, written once into a blank.
 * **It never fails what called it**, and it writes only onto the account bound to the login the deals were read from.
 * Only opening deals: a closing deal's order is the exit's, never how the trade was taken.
 */
export function fillOrderTypesOf(
  db: Db,
  account: Pick<Account, 'id' | 'mt5_account_number'>,
  read: { readonly login: number; readonly deals: readonly Deal[]; readonly orders: readonly DayOrder[] },
  now: Date,
  report: (cause: unknown) => void = console.error,
): number {
  if (account.mt5_account_number !== read.login) return 0
  try {
    const typeOf = orderTypesOfRead(read.orders)
    const fills = read.deals
      .filter((deal) => sideOfDeal(deal.entry) === 'opening')
      .flatMap((deal): OrderTypeFill[] => {
        const orderType = typeOf(deal.order)
        return orderType === null ? [] : [{ ticket: deal.ticket, order_type: orderType }]
      })
    return fills.length === 0 ? 0 : fillOrderTypes(db, account.id, fills, nowIsoWithOffset(now), { by: 'sync' })
  } catch (cause: unknown) {
    report(cause)
    return 0
  }
}
