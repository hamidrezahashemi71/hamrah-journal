import type { DaySyncProposal } from '../../shared/day-sync/proposal.ts'
import type { LedgerPair } from '../../shared/order-halves.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { RemovedTicket } from '../../shared/schemas/deleted-ticket.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import type { Measurement } from '../../shared/clock-history.ts'
import type { Db } from '../db/connection.ts'
import { listOffsetsFor } from './broker-clock-offsets.ts'
import { listRemovedTickets, listTicketedCards } from './card-batch.ts'
import { getMaxSortIndex, listBalanceAffectingCards } from './cards.ts'
import { listExecutorTickets } from './executor-orders.ts'
import { listExecutorTicketedPlans, listOrderPairs } from './executor-parts.ts'
import { listInstruments } from './instruments.ts'
import { listOpenPlans } from './open-plans.ts'
import { closedPlanIds } from './plan-closures.ts'

/**
 * **The journal as a sync reads it — once for the proposal, once for the writes** (5L-B, D-423). The three callers of
 * the sync engine (the day sync, "sync what's missing", the live guard's automatic recording) read the same facts
 * through here, so none can leave one out or read it another way.
 */

/** The facts every proposal is made from, whatever days it is over. The scope's own cards are the caller's to add. */
export interface SyncJournalFacts {
  readonly clockHistory: readonly Measurement[]
  readonly instruments: readonly Instrument[]
  readonly ticketed: readonly Card[]
  readonly deletedTicketed: readonly RemovedTicket[]
  readonly openPlans: readonly Card[]
  readonly closedPlanIds: readonly string[]
  readonly executorTickets: readonly string[]
  readonly orderPairs: readonly LedgerPair[]
}

/** `login` is the MetaTrader account the read came from: the clock's history is kept per login. */
export function readSyncFacts(db: Db, account: Pick<Account, 'id'>, login: number): SyncJournalFacts {
  return {
    clockHistory: listOffsetsFor(db, account.id, login),
    instruments: listInstruments(db, account.id), // this account's own definitions, never another broker's (0027)
    // A plan the executor placed an order for holds that order's ticket here, and only here (D-708).
    ticketed: [...listTicketedCards(db, account.id), ...listExecutorTicketedPlans(db, account.id)],
    deletedTicketed: listRemovedTickets(db, account.id),
    openPlans: listOpenPlans(db, account.id),
    closedPlanIds: closedPlanIds(db, account.id),
    // Every order the executor placed — a plan sent again holds several; none is a #plan row or a closure (UX-9, D-1013).
    executorTickets: listExecutorTickets(db, account.id, login),
    orderPairs: listOrderPairs(db, account.id, login), // a two-target plan's two trades are one leg (D-1241)
  }
}

/** The journal as the writes need it (`server/domain/sync-plan.ts`) — one read, made by the caller just before. */
export interface SyncJournal {
  readonly accountId: string
  readonly initialBalanceMinor: number
  /** Every live card that moves the balance (`listBalanceAffectingCards`). */
  readonly balanceCards: readonly Card[]
  /** The last sort index of each day a row is filed on; null for a day that holds no card yet. */
  readonly lastSortIndex: ReadonlyMap<string, number | null>
}

export function readSyncJournal(db: Db, account: Pick<Account, 'id' | 'initial_balance_minor'>, proposal: DaySyncProposal | null): SyncJournal {
  const days = proposal !== null && proposal.ok ? [...new Set(proposal.rows.map((row) => row.day))] : []
  return {
    accountId: account.id,
    initialBalanceMinor: account.initial_balance_minor,
    balanceCards: listBalanceAffectingCards(db, account.id),
    lastSortIndex: new Map(days.map((day) => [day, getMaxSortIndex(db, account.id, day)])),
  }
}
