import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { proposeDaySync } from '../../shared/day-sync/propose.ts'
import { dependsOn, type DaySyncProposal, type SyncRow } from '../../shared/day-sync/proposal.ts'
import { CardSchema } from '../../shared/schemas/card.ts'
import type { DealsReading } from '../../shared/schemas/deal.ts'
import { IdSchema, LocalDaySchema, TicketSchema } from '../../shared/schemas/primitives.ts'
import { bindingOf } from '../../shared/terminal-fill.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { daySyncFingerprint } from '../domain/day-sync-fingerprint.ts'
import { nextSortIndex } from '../domain/ordering.ts'
import { getAccount } from '../repository/accounts.ts'
import { applyDaySyncWrites, listDeletedTicketedCards, listTicketedCards, type SyncWrite } from '../repository/card-batch.ts'
import { getMaxSortIndex, listCardsByDay, listOpenPlans, WriteRefused } from '../repository/cards.ts'
import { listInstruments } from '../repository/instruments.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { balanceAtPlan } from './balance-at-plan.ts'
import { dealWindowFor } from './terminal-deals.ts'

/**
 * **"Sync this day with MetaTrader": the preview, and the one confirm that writes it** (day 23A-2,
 * HAMRAH_DAY_SYNC_SPEC §2–§3, D-321, D-322).
 *
 * `GET` reads the terminal and the journal and answers what the sync would write, with a fingerprint of it.
 * `POST` reads both AGAIN, recomputes, and writes the rows he ticked in one transaction — only if the
 * fingerprint is the one he saw. Nothing is written by arriving, on a timer, or in the background (§2), and
 * the rows themselves never come from the client: it sends tickets, the server decides what they mean.
 */

/** The reading's verdict without the snapshot: the preview needs the state, not the broker's raw rows. */
export type ReadingState = Exclude<DealsReading, { state: 'present' }> | { state: 'present' }

export interface DaySyncAnswer {
  readonly connector_url: string | null
  readonly reading: ReadingState
  /** Null unless MetaTrader was read. */
  readonly proposal: DaySyncProposal | null
  readonly fingerprint: string | null
}

const ApplySchema = z.strictObject({
  day: LocalDaySchema,
  account: IdSchema,
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  /** The rows to WRITE as new cards, by ticket. */
  ticked: z.array(TicketSchema),
  /** The rows to LINK to the card he typed, filling its blanks only (23B-1, D-311). Absent from a 23A-2 client. */
  linked: z.array(TicketSchema).default([]),
  /** The rows whose card is recorded from the `#plan` he typed beside it (23B-1, D-326). */
  with_plan: z.array(TicketSchema).default([]),
})

export function daySyncRoutes(source: TerminalSource, db: Db, now: () => Date = () => new Date()) {
  async function answer(day: string, accountId: string, signal: AbortSignal): Promise<DaySyncAnswer | null> {
    const account = getAccount(db, accountId)
    if (account === null) return null
    const window = dealWindowFor(day)
    const reading = await source.readDeals(window.from, window.to, signal)
    if (reading.state !== 'present') return { connector_url: source.url, reading, proposal: null, fingerprint: null }

    const proposal = proposeDaySync({
      day,
      snapshot: reading.snapshot,
      instruments: listInstruments(db),
      binding: bindingOf(account.mt5_account_number, reading.snapshot.account.number),
      ticketed: listTicketedCards(db, account.id),
      dayCards: listCardsByDay(db, account.id, day),
      deletedTicketed: listDeletedTicketedCards(db, account.id),
      openPlans: listOpenPlans(db, account.id),
    })
    return { connector_url: source.url, reading: { state: 'present' }, proposal, fingerprint: daySyncFingerprint(proposal) }
  }

  return new Hono()
    .get('/', async (c) => {
      const day = LocalDaySchema.safeParse(c.req.query('day'))
      if (!day.success) return c.json({ error: 'a day is needed, as YYYY-MM-DD' } as const, 400)
      const found = await answer(day.data, c.req.query('account') ?? '', c.req.raw.signal)
      return found === null ? c.json({ error: 'not found' } as const, 404) : c.json(found)
    })

    .post('/', zValidator('json', ApplySchema), async (c) => {
      const body = c.req.valid('json')
      const fresh = await answer(body.day, body.account, c.req.raw.signal)
      if (fresh === null) return c.json({ error: 'not found' } as const, 404)
      if (fresh.proposal === null || !fresh.proposal.ok || fresh.fingerprint !== body.fingerprint) {
        return c.json({ error: 'MetaTrader or the journal changed since the preview', answer: fresh } as const, 409)
      }

      const refusal = choiceRefusal(fresh.proposal.rows, body.ticked, body.linked) ?? planTwinRefusal(fresh.proposal.rows, body)
      if (refusal !== null) return c.json({ error: refusal } as const, 400)
      try {
        const at = nowIsoWithOffset(now())
        const written = applyDaySyncWrites(db, writesFor(fresh.proposal.rows, body, at), at)
        return c.json({ written }, 201)
      } catch (error) {
        if (error instanceof WriteRefused) return c.json({ error: error.message, answer: fresh } as const, 409)
        throw error
      }
    })

  /**
   * The rows as writes, in the proposal's order — plans before the trades recorded from them, each plan's id
   * known before its trade is built: a new card's own, or the id of the card he typed that the plan row was
   * linked to. Every column the server owns is set here for a new card: the day is the tab's (§2), the sort
   * index follows the day's last, and the balance is the one a form save would freeze (`balanceAtPlan`).
   * Judgement stays empty: no body, no timeframe, no risk he asked for. A link carries only what `link.fills`
   * named — the five R-a columns, never a price or a time (D-323).
   */
  function writesFor(rows: readonly SyncRow[], body: z.infer<typeof ApplySchema>, at: string): SyncWrite[] {
    const ids = new Map<string, string>()
    let sortIndex = getMaxSortIndex(db, body.account, body.day)
    const planId = (row: SyncRow): string | null => {
      if (row.plan === null) return body.with_plan.includes(row.ticket) ? (row.plan_twin?.card_id ?? null) : null
      return 'card_id' in row.plan ? row.plan.card_id : (ids.get(row.plan.row_ticket) ?? null)
    }
    /** The trade a result settles: a live card's id, or the id its trade row got above — written, or his own card linked. */
    const settlesId = (row: SyncRow): string | null => {
      if (row.settles === null) return null
      if ('card_id' in row.settles) return row.settles.card_id
      return 'row_ticket' in row.settles ? (ids.get(row.settles.row_ticket) ?? null) : null
    }

    return rows.flatMap((row): SyncWrite[] => {
      if (body.linked.includes(row.ticket) && row.twin !== null && row.link !== null) {
        ids.set(row.ticket, row.twin.card_id)
        const plan = planId(row)
        const fills = body.with_plan.includes(row.ticket) ? [...row.link.fills, 'from_plan_card_id' as const] : row.link.fills
        const values = Object.fromEntries(fills.flatMap((column) => {
          const value = column === 'from_plan_card_id' ? plan : row.columns[column]
          return value === null || value === undefined ? [] : [[column, value]]
        }))
        return [{ fill: { card_id: row.twin.card_id, values } }]
      }
      if (!body.ticked.includes(row.ticket)) return []
      const id = crypto.randomUUID()
      ids.set(row.ticket, id)
      sortIndex = nextSortIndex(sortIndex)
      return [{
        create: CardSchema.parse({
          ...row.columns,
          id, account_id: body.account, day: body.day, kind: row.kind, timeframe: null, body: '',
          // A result's net is the closing deal's (23B-1d); every other kind holds no money.
          profit_minor: row.columns.profit_minor ?? null, loss_minor: row.columns.loss_minor ?? null,
          risk_input_mode: null, risk_pct_bp: null, balance_at_plan_minor: balanceAtPlan(db, row.kind, body.account),
          from_plan_card_id: planId(row), settles_card_id: settlesId(row),
          deleted_at: null, sort_index: sortIndex, created_at: at, updated_at: at,
        }),
      }]
    })
  }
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
 *   (`data-integrity-reviewer`, 23A-2), or a result settling a trade row (23B-1d): written alone it would land
 *   unlinked for good (both columns are write-once), and the next sync calls it already synced.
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
function planTwinRefusal(rows: readonly SyncRow[], body: z.infer<typeof ApplySchema>): string | null {
  const asked = rows.filter((row) => body.with_plan.includes(row.ticket))
  const offered = asked.length === body.with_plan.length && asked.every((row) => row.plan_twin !== null)
  if (!offered) return `no plan of yours was offered for: ${body.with_plan.join(', ')}`
  const skipped = asked.filter((row) => !body.ticked.includes(row.ticket) && !body.linked.includes(row.ticket))
  if (skipped.length > 0) return `a plan chosen for a row that is not written or linked: ${skipped.map((row) => row.ticket).join(', ')}`
  const plans = asked.map((row) => row.plan_twin?.card_id)
  const twice = asked.filter((row, index) => plans.indexOf(row.plan_twin?.card_id) !== index)
  return twice.length > 0 ? `one plan of yours chosen for two rows: ${twice.map((row) => row.ticket).join(', ')}` : null
}

export const DAY_SYNC_PATH = '/day-sync'

export type DaySyncAppType = ReturnType<typeof daySyncRoutes>
