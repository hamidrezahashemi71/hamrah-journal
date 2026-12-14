import type { Card } from '../../shared/schemas/card.ts'
import type { RemovedTicket } from '../../shared/schemas/deleted-ticket.ts'
import type { BrokerClosure } from '../../shared/schemas/plan-closure.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMNS } from './card-columns.ts'
import { fillBlanks, inheritPlanGrade, inheritPlanSetup, type BlankFill } from './card-link.ts'
import { fillStops, type StopFill } from './card-stops.ts'
import { markNewPlanOnChart } from './plan-chart.ts'
import { latestRevisionId, type WrittenBy } from './card-revisions.ts'
import { createCardWithBreakout } from './card-breakout.ts'
import { getCard } from './cards.ts'
import { listDestroyedTickets } from './deleted-tickets.ts'
import { insertBrokerClosure } from './plan-closures.ts'
import { visible } from './card-visibility.ts'

/**
 * One write of the day sync: a new card, a card he typed with its blanks filled (23B-1, D-323), or a plan closed by the
 * broker's order state (23B-5, D-359) — the closure's `created_at` is the write's own.
 */
/** Every write of the batch is the sync's (FIELD-1E, D-602). */
const BY_SYNC = { by: 'sync' } as const satisfies WrittenBy

export type SyncWrite =
  | { readonly create: Card }
  | { readonly fill: BlankFill }
  | { readonly close: Omit<BrokerClosure, 'source' | 'created_at'> }
  /** A `#trade` already written, taking the stops into its blank columns (23C-2, D-375). */
  | { readonly stops: StopFill }

/**
 * **Several cards written as one** (day 23A-2; links since 23B-1) — the day sync's apply.
 *
 * Every card goes through `createCard`, so the ticket index (D-235), the link rule (D-091) and the row's own
 * CHECKs refuse exactly what they refuse for a card saved from the form. What this adds is that the cards are
 * ALL written or NONE is: one confirm in the preview is one transaction (HAMRAH_DAY_SYNC_SPEC §2), so a refusal
 * on the third card leaves no first two behind for him to find and undo by hand.
 *
 * A link is in the same transaction (D-311): a refused fill — a twin that took a ticket since, a plan link to the
 * wrong kind — undoes the cards written before it, and the other way round.
 *
 * Order is the caller's and it matters: a `#trade` recorded from a `#plan` of the same sync is written after it,
 * because its link must point at a row that exists.
 *
 * **Every write here is the sync's in the history** (FIELD-1E, D-602) — both callers are a sync, his confirmed preview
 * and the automatic recording; a card it creates is revision 0 by `sync`, a fill or a closure a revision by `sync`.
 */
export function applyDaySyncWrites(db: Db, writes: readonly SyncWrite[], updatedAt: string, newPlanOnChart = false): Card[] {
  const write = db.transaction((all: readonly SyncWrite[]) =>
    all.flatMap((one): Card[] => {
      if ('create' in one) {
        const created = createdWithItsPlanSetup(db, one.create)
        // A plan the sync writes is a plan like any other (UX-11 item 28, D-1051): on the chart while his switch is on.
        return [newPlanOnChart ? markNewPlanOnChart(db, created) : created]
      }
      if ('fill' in one) return [fillBlanks(db, one.fill, updatedAt, BY_SYNC)]
      if ('stops' in one) return [fillStops(db, one.stops, updatedAt, BY_SYNC)]
      insertBrokerClosure(db, { ...one.close, created_at: updatedAt }, BY_SYNC)
      return []
    }),
  )
  return write(writes)
}

/**
 * A card the sync writes already linked to a plan — the fill of a pending order — takes that plan's setup in the same
 * transaction (D-536): the link is set by the INSERT, so `fillBlanks` never sees it. The setup joins the card's revision 0:
 * it is part of how the sync wrote the card, not a later edit of it.
 */
function createdWithItsPlanSetup(db: Db, card: Card): Card {
  const created = createCardWithBreakout(db, card, BY_SYNC) // with its pending breakout snapshot (BRK-1, D-869)
  const join = { ...BY_SYNC, join: latestRevisionId(db, created.id) }
  if (created.from_plan_card_id === null) return created
  // Both, always: a trade may take the plan's grade (PLAN-3, D-837) without its setup, or the reverse.
  const tookSetup = inheritPlanSetup(db, created.id, created.updated_at, join)
  const tookGrade = inheritPlanGrade(db, created.id, created.updated_at, join)
  return tookSetup || tookGrade ? (getCard(db, created.id) ?? created) : created
}

/**
 * **Every live card in the account that holds a MetaTrader ticket, of any kind** — what the day sync counts as
 * already synced, and the plans a deal may be recorded from. Live only, as `idx_cards_ticket` is (D-229): a
 * deleted card's ticket is free, so its deal is proposed again. Names no kind; the engine asks the registry.
 */
export function listTicketedCards(db: Db, accountId: string): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND mt5_ticket IS NOT NULL AND ${visible('live')}`)
    .all(accountId)
  return rows.map((row) => cardOfRow(row))
}

/**
 * **Every ticket of the account whose card he removed** (23B-1, D-324): the deleted cards that hold one, and the
 * tickets of the cards he then destroyed for good (`deleted_card_tickets`, 0022). Not to stop a row at the index — a
 * removed card's ticket is free (D-229) — but to say so: the row it held is proposed unticked, with a line naming what
 * he did, and the automatic recording, which writes only what is proposed ticked, never writes it back.
 */
export function listRemovedTickets(db: Db, accountId: string): RemovedTicket[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND mt5_ticket IS NOT NULL AND ${visible('deleted')}`)
    .all(accountId)
  return [...rows.map((row) => cardOfRow(row)), ...listDestroyedTickets(db, accountId)]
}

/**
 * **Every live card of the account filed on or after a day** (day 23B-2) — the cards "sync what's missing" compares
 * its rows with, each only against the cards of its own day. `day` is `YYYY-MM-DD`, so the comparison is the calendar's.
 */
export function listLiveCardsFrom(db: Db, accountId: string, fromDay: string): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND day >= ? AND ${visible('live')}`)
    .all(accountId, fromDay)
  return rows.map((row) => cardOfRow(row))
}

/**
 * **Every live card of the account filed from one day to another, inclusive** (GREEN-1, D-657) — the window a trade's
 * stamps are read from: his days around the tab, because a broker's day sits across two of his. Names no kind.
 */
export function listCardsInDays(db: Db, accountId: string, fromDay: string, toDay: string): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND day BETWEEN ? AND ? AND ${visible('live')}`)
    .all(accountId, fromDay, toDay)
  return rows.map((row) => cardOfRow(row))
}

/**
 * **Every live card of the account that belongs to these positions** (HOUG-1, data-integrity-reviewer's M1) — a later leg
 * names its position by `pyramid_id`, its leg 1 by its own `mt5_ticket`, so one query brings every leg of a pyramid
 * whatever day each is filed on: a position is judged whole, never on the legs a window happened to hold. Names no kind.
 */
export function listCardsOfPositions(db: Db, accountId: string, keys: readonly string[]): Card[] {
  if (keys.length === 0) return []
  const marks = keys.map(() => '?').join(', ')
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND (pyramid_id IN (${marks}) OR mt5_ticket IN (${marks})) AND ${visible('live')}`)
    .all(accountId, ...keys, ...keys)
  return rows.map((row) => cardOfRow(row))
}
