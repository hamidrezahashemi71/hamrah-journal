import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { proposeDaySync } from '../../shared/day-sync/propose.ts'
import type { DaySyncProposal, SyncRow } from '../../shared/day-sync/proposal.ts'
import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import type { DealsReading } from '../../shared/schemas/deal.ts'
import { IdSchema, LocalDaySchema, TicketSchema } from '../../shared/schemas/primitives.ts'
import { bindingOf } from '../../shared/terminal-fill.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { daySyncFingerprint } from '../domain/day-sync-fingerprint.ts'
import { nextSortIndex } from '../domain/ordering.ts'
import { getAccount } from '../repository/accounts.ts'
import { createCardsTogether, listTicketedCards } from '../repository/card-batch.ts'
import { getMaxSortIndex, listCardsByDay, WriteRefused } from '../repository/cards.ts'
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
  /** The rows he left ticked, by ticket. */
  ticked: z.array(TicketSchema),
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

      const rows = fresh.proposal.rows
      const unknown = body.ticked.filter((ticket) => !rows.some((row) => row.ticket === ticket))
      if (unknown.length > 0) return c.json({ error: `not a row of this preview: ${unknown.join(', ')}` } as const, 400)

      const chosen = rows.filter((row) => body.ticked.includes(row.ticket))
      /**
       * A trade recorded from a plan row of THIS sync is written with that plan or not at all: written alone it
       * would land unlinked, and the next sync calls it already synced, so the link could never be made
       * (`data-integrity-reviewer`, 23A-2). The panel ticks the two together; this holds it for any caller.
       */
      const orphaned = chosen.flatMap((row) =>
        row.plan !== null && 'row_ticket' in row.plan && !body.ticked.includes(row.plan.row_ticket) ? [`${row.ticket} (${row.plan.row_ticket})`] : [],
      )
      if (orphaned.length > 0) {
        return c.json({ error: `recorded from a plan row left unticked — tick both or neither: ${orphaned.join(', ')}` } as const, 400)
      }
      try {
        const written = createCardsTogether(db, cardsFor(chosen, body.account, body.day))
        return c.json({ written }, 201)
      } catch (error) {
        if (error instanceof WriteRefused) return c.json({ error: error.message, answer: fresh } as const, 409)
        throw error
      }
    })

  /**
   * The rows as cards, in the proposal's order — plans before the trades recorded from them, each id known
   * before its trade is built. Every column the server owns is set here: the day is the tab's (§2), the sort
   * index follows the day's last, and the balance is the one a form save would freeze (`balanceAtPlan`).
   * Judgement stays empty: no body, no timeframe, no risk he asked for.
   */
  function cardsFor(chosen: readonly SyncRow[], accountId: string, day: string): Card[] {
    const at = nowIsoWithOffset(now())
    const written = new Map<string, string>()
    let sortIndex = getMaxSortIndex(db, accountId, day)
    return chosen.map((row) => {
      const id = crypto.randomUUID()
      written.set(row.ticket, id)
      sortIndex = nextSortIndex(sortIndex)
      const plan = row.plan === null ? null : 'card_id' in row.plan ? row.plan.card_id : (written.get(row.plan.row_ticket) ?? null)
      return CardSchema.parse({
        ...row.columns,
        id, account_id: accountId, day, kind: row.kind, timeframe: null, body: '', profit_minor: null, loss_minor: null,
        risk_input_mode: null, risk_pct_bp: null, balance_at_plan_minor: balanceAtPlan(db, row.kind, accountId),
        from_plan_card_id: plan, deleted_at: null, sort_index: sortIndex, created_at: at, updated_at: at,
      })
    })
  }
}

export const DAY_SYNC_PATH = '/day-sync'

export type DaySyncAppType = ReturnType<typeof daySyncRoutes>
