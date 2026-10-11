import { z } from 'zod'

import { dependsOn, type ClosureRow, type DaySyncProposal, type StopRow, type SyncRow } from '../../shared/day-sync/proposal.ts'
import { CardSchema } from '../../shared/schemas/card.ts'
import { TicketSchema } from '../../shared/schemas/primitives.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { nextSortIndex } from '../domain/ordering.ts'
import { applyDaySyncWrites, type SyncWrite } from '../repository/card-batch.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { getMaxSortIndex, WriteRefused } from '../repository/cards.ts'
import { balanceAtPlan } from './balance-at-plan.ts'
import { withPastDayDenominators } from './past-day-balance.ts'

/**
 * **The one confirm both syncs share** (day 23A-2, D-322; shared since 23B-2) — the day sync's and "sync what's
 * missing"'s. What a confirm may ask for, and how the rows he chose become writes in one transaction. The two routes
 * differ only in which days they read; everything after the read is here, once.
 */

/** What a confirm sends beside the fingerprint: tickets only — the rows are always the server's. */
export const ChoicesShape = {
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  /** The rows to WRITE as new cards, by ticket. */
  ticked: z.array(TicketSchema),
  /** The rows to LINK to the card he typed, filling its blanks only (23B-1, D-311). Absent from a 23A-2 client. */
  linked: z.array(TicketSchema).default([]),
  /** The rows whose card is recorded from the `#plan` he typed beside it (23B-1, D-326). */
  with_plan: z.array(TicketSchema).default([]),
  /** The closure rows to write — the plans the broker's order state closes (23B-5, D-359). Absent from an older client. */
  closed: z.array(TicketSchema).default([]),
  /** The stop rows to write — all the preview offered, or none (23C-2, one tick for the group). Absent from an older client. */
  stopped: z.array(TicketSchema).default([]),
  /** The add rows he says are NOT adds: each is written as the first leg of a pyramid of its own (5L-B2). Absent from an older client. */
  not_adds: z.array(TicketSchema).default([]),
}

export interface Choices {
  readonly fingerprint: string
  readonly ticked: readonly string[]
  readonly linked: readonly string[]
  readonly with_plan: readonly string[]
  readonly closed: readonly string[]
  readonly stopped: readonly string[]
  readonly not_adds: readonly string[]
}

export type ApplyOutcome =
  | { readonly status: 201; readonly written: Card[] }
  | { readonly status: 400; readonly error: string }
  | { readonly status: 409; readonly error: string }

/**
 * Recomputed proposal in, his choices in — the cards written, or why not. `fresh` is the server's own read made for
 * this confirm; a fingerprint other than the one he saw is a 409 the caller answers with the new preview.
 */
export function applySync(
  db: Db,
  accountId: string,
  fresh: { readonly proposal: DaySyncProposal | null; readonly fingerprint: string | null },
  choices: Choices,
  now: Date,
): ApplyOutcome {
  if (fresh.proposal === null || !fresh.proposal.ok || fresh.fingerprint !== choices.fingerprint) {
    return { status: 409, error: 'MetaTrader or the journal changed since the preview' }
  }
  const { rows, closures, stops } = fresh.proposal
  const refusal = choiceRefusal(rows, choices.ticked, choices.linked) ?? planTwinRefusal(rows, choices) ?? closedRefusal(closures, choices.closed)
    ?? offeredRefusal('stop row', stops, choices.stopped) ?? offeredRefusal('row offered as an add', rows.filter((row) => row.add !== null), choices.not_adds)
  if (refusal !== null) return { status: 400, error: refusal }
  try {
    const at = nowIsoWithOffset(now)
    const writes = withPastDayDenominators(db, accountId, [...writesFor(db, accountId, rows, choices, at), ...closesFor(closures, choices.closed), ...stopFillsFor(stops, choices.stopped)], localDay(now))
    return { status: 201, written: applyDaySyncWrites(db, writes, at) }
  } catch (error) {
    if (error instanceof WriteRefused) return { status: 409, error: error.message }
    throw error
  }
}

/**
 * The rows as writes, in the proposal's order — plans before the trades recorded from them, each plan's id
 * known before its trade is built: a new card's own, or the id of the card he typed that the plan row was
 * linked to. Every column the server owns is set here for a new card: **the day is the row's own** (the tab on the
 * day sync, §2; each fact's own on "sync what's missing", 23B-2), the sort index follows the last on that day, and
 * the balance is the one a form save would freeze (`balanceAtPlan`) — replaced, on a card filed before today, by that
 * day's starting balance (`withPastDayDenominators`, 23B-3). Judgement stays empty: no body, no timeframe, no
 * risk he asked for. A link carries only what `link.fills` named — the five R-a columns, never a price or a time
 * (D-323) — so a card he typed is linked without a pyramid, which stays his to set in its form.
 */
function writesFor(db: Db, accountId: string, rows: readonly SyncRow[], choices: Choices, at: string): SyncWrite[] {
  const ids = new Map<string, string>()
  const lastIndex = new Map<string, number | null>()
  const nextIndexOn = (day: string): number => {
    const next = nextSortIndex(lastIndex.has(day) ? (lastIndex.get(day) ?? null) : getMaxSortIndex(db, accountId, day))
    lastIndex.set(day, next)
    return next
  }
  const planId = (row: SyncRow): string | null => {
    if (row.plan === null) return choices.with_plan.includes(row.ticket) ? (row.plan_twin?.card_id ?? null) : null
    return 'card_id' in row.plan ? row.plan.card_id : (ids.get(row.plan.row_ticket) ?? null)
  }
  /** The trade a result settles: a live card's id, or the id its trade row got above — written, or his own card linked. */
  const settlesId = (row: SyncRow): string | null => {
    if (row.settles === null) return null
    if ('card_id' in row.settles) return row.settles.card_id
    return 'row_ticket' in row.settles ? (ids.get(row.settles.row_ticket) ?? null) : null
  }

  return rows.flatMap((row): SyncWrite[] => {
    if (choices.linked.includes(row.ticket) && row.twin !== null && row.link !== null) {
      ids.set(row.ticket, row.twin.card_id)
      const plan = planId(row)
      const fills = choices.with_plan.includes(row.ticket) ? [...row.link.fills, 'from_plan_card_id' as const] : row.link.fills
      const values = Object.fromEntries(fills.flatMap((column) => {
        const value = column === 'from_plan_card_id' ? plan : row.columns[column]
        return value === null || value === undefined ? [] : [[column, value]]
      }))
      return [{ fill: { card_id: row.twin.card_id, values } }, ...closeOf(row, row.twin.card_id)]
    }
    if (!choices.ticked.includes(row.ticket)) return []
    const id = crypto.randomUUID()
    ids.set(row.ticket, id)
    return [{
      create: CardSchema.parse({
        ...row.columns,
        // His correction of the proposal: not an add, so the first leg of a pyramid named after its own deal (5L-B2).
        ...(row.add !== null && choices.not_adds.includes(row.ticket) ? { pyramid_id: row.ticket, leg_index: 1 } : {}),
        id, account_id: accountId, day: row.day, kind: row.kind, timeframe: null, body: '',
        // A result's net is the closing deal's (23B-1d); every other kind holds no money.
        profit_minor: row.columns.profit_minor ?? null, loss_minor: row.columns.loss_minor ?? null,
        risk_input_mode: null, risk_pct_bp: null, balance_at_plan_minor: balanceAtPlan(db, row.kind, accountId),
        from_plan_card_id: planId(row), settles_card_id: settlesId(row),
        deleted_at: null, sort_index: nextIndexOn(row.day), created_at: at, updated_at: at,
      }),
    }, ...closeOf(row, id)]
  })
}

/** A plan row for an order already ended carries its closure: written right after the plan, in the same write (D-359). */
function closeOf(row: SyncRow, cardId: string): SyncWrite[] {
  if (row.closure === null) return []
  return [{ close: { id: crypto.randomUUID(), card_id: cardId, order_ticket: row.ticket, order_state: row.closure.state, broker_time: row.closure.broker_time, closed_at: row.closure.closed_at } }]
}

/** The closures he confirmed, onto the plans already in the journal — after every card of the write. */
function closesFor(closures: readonly ClosureRow[], closed: readonly string[]): SyncWrite[] {
  return closures.filter((row) => closed.includes(row.ticket)).map((row) => ({
    close: { id: crypto.randomUUID(), card_id: row.plan.card_id, order_ticket: row.ticket, order_state: row.state, broker_time: row.broker_time, closed_at: row.closed_at },
  }))
}

/** The stop rows he confirmed, onto the cards already in the journal — last, after every card of the write (23C-2). */
function stopFillsFor(stops: readonly StopRow[], stopped: readonly string[]): SyncWrite[] {
  return stops.filter((row) => stopped.includes(row.ticket)).map((row) => ({ stops: { card_id: row.card.card_id, ticket: row.ticket, values: row.fills } }))
}

/** A ticket of a group the preview did not offer means nothing: the client sends tickets, never evidence. */
function offeredRefusal(what: string, offered: readonly { readonly ticket: string }[], sent: readonly string[]): string | null {
  const unknown = sent.filter((ticket) => !offered.some((row) => row.ticket === ticket))
  return unknown.length > 0 ? `not a ${what} of this preview: ${unknown.join(', ')}` : null
}

/** A closure ticket the preview did not offer means nothing: the client sends tickets, never evidence. */
function closedRefusal(closures: readonly ClosureRow[], closed: readonly string[]): string | null {
  const unknown = closed.filter((ticket) => !closures.some((row) => row.ticket === ticket))
  return unknown.length > 0 ? `not a closure of this preview: ${unknown.join(', ')}` : null
}

/**
 * **What a confirm may not ask for**, as a sentence — or null. The client cannot send rows, only tickets, and
 * these are the ticket sets that mean nothing or would write something he could not have seen:
 *
 * - a ticket not in the preview;
 * - one row both written and linked — a new card AND his own filled would be the double record a twin exists
 *   to prevent;
 * - a link on a row with no twin, or with no link to offer (a `#result`'s twin only unticks it, D-310), or two rows
 *   linked to one card he typed (only the first could take a ticket);
 * - a row that depends on another row of this sync, chosen without it — a trade recorded from a plan row
 *   (`data-integrity-reviewer`, 23A-2), or a result settling a trade row (23B-1d), on its own day or another
 *   (23B-2): written alone it would land unlinked for good (both columns are write-once), and the next sync calls it
 *   already synced.
 */
export function choiceRefusal(rows: readonly SyncRow[], ticked: readonly string[], linked: readonly string[]): string | null {
  const unknown = [...ticked, ...linked].filter((ticket) => !rows.some((row) => row.ticket === ticket))
  if (unknown.length > 0) return `not a row of this preview: ${unknown.join(', ')}`
  const both = ticked.filter((ticket) => linked.includes(ticket))
  if (both.length > 0) return `written and linked at once — choose one: ${both.join(', ')}`
  const linkedRows = rows.filter((row) => linked.includes(row.ticket))
  const twinless = linkedRows.filter((row) => row.twin === null || row.link === null).map((row) => row.ticket)
  if (twinless.length > 0) return `no card of yours to link to: ${twinless.join(', ')}`
  const twins = linkedRows.map((row) => row.twin?.card_id)
  const shared = linkedRows.filter((row, index) => twins.indexOf(row.twin?.card_id) !== index).map((row) => row.ticket)
  if (shared.length > 0) return `one card of yours linked to two rows: ${shared.join(', ')}`

  const chosen = new Set([...ticked, ...linked])
  const orphaned = rows.flatMap((row) =>
    dependsOn(row).filter((ticket) => chosen.has(row.ticket) && !chosen.has(ticket)).map((ticket) => `${row.ticket} (${ticket})`),
  )
  return orphaned.length > 0 ? `linked to a row left unticked — tick both or neither: ${orphaned.join(', ')}` : null
}

/**
 * **A typed plan chosen as a row's plan** (D-326) must be one the preview offered, on a row he is writing or
 * linking — a plan link on a skipped row would be a choice with nothing to land on — and one typed plan is the
 * plan of one row: the preview offered it to each look-alike deal, and only he can say which one it was.
 */
function planTwinRefusal(rows: readonly SyncRow[], choices: Choices): string | null {
  const asked = rows.filter((row) => choices.with_plan.includes(row.ticket))
  const offered = asked.length === choices.with_plan.length && asked.every((row) => row.plan_twin !== null)
  if (!offered) return `no plan of yours was offered for: ${choices.with_plan.join(', ')}`
  const skipped = asked.filter((row) => !choices.ticked.includes(row.ticket) && !choices.linked.includes(row.ticket))
  if (skipped.length > 0) return `a plan chosen for a row that is not written or linked: ${skipped.map((row) => row.ticket).join(', ')}`
  const plans = asked.map((row) => row.plan_twin?.card_id)
  const twice = asked.filter((row, index) => plans.indexOf(row.plan_twin?.card_id) !== index)
  return twice.length > 0 ? `one plan of yours chosen for two rows: ${twice.map((row) => row.ticket).join(', ')}` : null
}
