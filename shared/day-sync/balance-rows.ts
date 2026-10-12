import { brokerStampIso } from '../broker-clock.ts'
import { kindFilledFrom } from '../card-kinds/index.ts'
import { cardsOfKind } from '../card-kinds/link.ts'
import type { CardKindId } from '../card-kinds/types.ts'
import type { Placement } from '../clock-history.ts'
import { openingDeposits } from '../reconcile/opening-deposits.ts'
import { tradeStampsOf } from '../refused-deals.ts'
import type { Card } from '../schemas/card.ts'
import type { BalanceDeal, Deal } from '../schemas/deal.ts'
import type { RemovedTicket } from '../schemas/deleted-ticket.ts'
import { deletedHolding } from './look-alikes.ts'
import type { SyncedRow, SyncRow } from './proposal.ts'
import type { SyncInput } from './sync-input.ts'

/**
 * **A `#balance` row per deposit or withdrawal the journal does not hold** (day 23B-4; the queue's 23B-2 additions).
 * Pure; `propose.ts` calls it beside the deal rows, in both syncs.
 *
 * **The exact-sum rule stays** (D-339): a balance row the initial balance already holds — before the day the account
 * opened, or the opening deposits that add up to it exactly — is never a row, or the money would count twice. Every
 * other one in scope is a row, placed on its day by the offset valid on its date like every other row. Two start
 * **unticked**: the opening rows that did **not** add up (some of that money may already be the initial balance — his
 * call, owner's ruling), and one whose card he deleted (D-324). A ticket a live `#balance` holds is already synced.
 */
export interface BalanceRowsInput {
  readonly balanceKind: CardKindId
  readonly balanceDeals: readonly BalanceDeal[]
  /** The trading deals of the read — where the first trade is found. */
  readonly deals: readonly Pick<Deal, 'broker_time_unix'>[]
  readonly openedOn: string
  readonly initialBalanceMinor: number
  /** Whether the read reaches back to the day the account opened (`openingDeposits`). */
  readonly readsTheOpening: boolean
  readonly ticketed: readonly Card[]
  readonly deletedTicketed: readonly RemovedTicket[]
  readonly inScope: (day: string) => boolean
  readonly placed: (stamp: number) => Placement
}

/**
 * **The sync's balance rows, or none** — judged against the account, so only when the caller gave its facts and the
 * day it opened; and only while a kind takes a balance row (the registry's `DEAL`/`balance`, never a literal here).
 */
export function balanceRowsOf(input: SyncInput, placed: (stamp: number) => Placement): { rows: SyncRow[]; synced: SyncedRow[] } {
  const balanceKind = kindFilledFrom('DEAL', 'balance')
  if (balanceKind === null || input.balanceFacts === null || input.openedOn === undefined) return { rows: [], synced: [] }
  return balanceRows({
    balanceKind: balanceKind.id, balanceDeals: input.snapshot.balance_deals, deals: tradeStampsOf(input.snapshot), openedOn: input.openedOn,
    ...input.balanceFacts, ticketed: input.ticketed, deletedTicketed: input.deletedTicketed, inScope: input.inScope, placed,
  })
}

export function balanceRows(input: BalanceRowsInput): { rows: SyncRow[]; synced: SyncedRow[] } {
  const { balanceKind } = input
  const judged = openingDeposits({
    balanceDeals: input.balanceDeals, deals: input.deals, openedOn: input.openedOn, initialBalanceMinor: input.initialBalanceMinor,
    dayOf: (stamp) => input.placed(stamp).day, readsTheOpening: input.readsTheOpening,
  })
  const held = new Set(cardsOfKind(input.ticketed, balanceKind).flatMap((card) => card.mt5_ticket ?? []))
  const deleted = cardsOfKind(input.deletedTicketed, balanceKind)
  const unmatched = new Set(judged.unmatchedOpening.map((row) => row.ticket))

  const rows: SyncRow[] = []
  const synced: SyncedRow[] = []
  const ordered = [...judged.uncovered].sort((a, b) => a.broker_time_unix - b.broker_time_unix || a.ticket.localeCompare(b.ticket))
  const seen = new Set<string>()
  for (const operation of ordered) {
    // One row per ticket, even if a read listed one twice: two would fail the confirm whole on the ticket index.
    if (seen.has(operation.ticket)) continue
    seen.add(operation.ticket)
    const place = input.placed(operation.broker_time_unix)
    if (!input.inScope(place.day)) continue
    if (held.has(operation.ticket)) {
      synced.push({ ticket: operation.ticket, kind: balanceKind })
      continue
    }
    const brokerTime = brokerStampIso(operation.broker_time_unix)
    const holder = deletedHolding(deleted, [operation.ticket])
    const openingSum = unmatched.has(operation.ticket)
      ? { sum_minor: judged.openingSumMinor, initial_minor: input.initialBalanceMinor }
      : null
    rows.push({
      ticket: operation.ticket,
      kind: balanceKind,
      day: place.day,
      // A balance row has no instrument and no price: nothing here is formatted at a scale.
      symbol: '',
      broker_time: brokerTime,
      scale: 1,
      clock_assumed: place.assumed,
      columns: { amount_minor: operation.amount_minor, mt5_ticket: operation.ticket, mt5_broker_time: brokerTime, occurred_at: place.instant },
      plan: null,
      settles: null,
      twin: null,
      link: null,
      deleted: holder,
      plan_twin: null,
      opening_sum: openingSum, closure: null, add: null,
      choice: holder === null && openingSum === null ? 'write' : 'skip',
    })
  }
  return { rows, synced }
}
