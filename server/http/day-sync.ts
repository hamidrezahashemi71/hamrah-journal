import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { proposeDaySync } from '../../shared/day-sync/propose.ts'
import type { DaySyncProposal } from '../../shared/day-sync/proposal.ts'
import type { DealsReading } from '../../shared/schemas/deal.ts'
import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { bindingOf } from '../../shared/terminal-fill.ts'
import type { Db } from '../db/connection.ts'
import { daySyncFingerprint } from '../domain/day-sync-fingerprint.ts'
import { getAccount } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { listDeletedTicketedCards, listTicketedCards } from '../repository/card-batch.ts'
import { listCardsByDay } from '../repository/cards.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { closedPlanIds } from '../repository/plan-closures.ts'
import { listInstruments } from '../repository/instruments.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { NO_STOP_FILES, type StopFileSource } from '../terminal/stop-files.ts'
import type { StopReads } from '../../shared/day-sync/sync-input.ts'
import { recordMeasuredClock } from './record-clock.ts'
import { applySync, ChoicesShape } from './sync-apply.ts'
import { dealWindowFor, readsTheOpening } from './terminal-deals.ts'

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

const ApplySchema = z.strictObject({ day: LocalDaySchema, account: IdSchema, ...ChoicesShape })

export function daySyncRoutes(source: TerminalSource, db: Db, now: () => Date = () => new Date(), stops: StopFileSource = NO_STOP_FILES) {
  async function answer(day: string, accountId: string, signal: AbortSignal): Promise<DaySyncAnswer | null> {
    const account = getAccount(db, accountId)
    if (account === null) return null
    const window = dealWindowFor(day)
    const reading = await source.readDeals(window.from, window.to, signal)
    if (reading.state !== 'present') return { connector_url: source.url, reading, proposal: null, fingerprint: null }
    recordMeasuredClock(db, account, reading.snapshot, now()) // the clock's history, before 10-25 (23B-3)

    const proposal = proposeDaySync({
      day,
      openedOn: account.opened_on,
      snapshot: reading.snapshot,
      clockHistory: listOffsetsFor(db, account.id, reading.snapshot.account.number),
      balanceFacts: { initialBalanceMinor: account.initial_balance_minor, readsTheOpening: readsTheOpening(window, account.opened_on) }, // after the record above, so this read's own is kept first (23B-4)
      instruments: listInstruments(db),
      binding: bindingOf(account.mt5_account_number, reading.snapshot.account.number),
      ticketed: listTicketedCards(db, account.id),
      dayCards: listCardsByDay(db, account.id, day),
      deletedTicketed: listDeletedTicketedCards(db, account.id),
      openPlans: listOpenPlans(db, account.id),
      closedPlanIds: closedPlanIds(db, account.id),
      stopReads: await readStops(stops, reading.snapshot.account.number, day, signal), // the recorder and the tab's log (23C-2)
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
      const outcome = applySync(db, body.account, fresh, body, now())
      if (outcome.status === 201) return c.json({ written: outcome.written }, 201)
      if (outcome.status === 400) return c.json({ error: outcome.error } as const, 400)
      return c.json({ error: outcome.error, answer: fresh } as const, 409)
    })
}

/**
 * **What the stops are read from** (day 23C-2): the recorder's files, then the tab's day of this terminal's log. Null
 * when the recorder was not read — then the log is not asked for either, so it can never stand in for the recorder.
 */
async function readStops(stops: StopFileSource, account: number, day: string, signal: AbortSignal): Promise<StopReads | null> {
  const recorder = await stops.readRecorderFiles(account, signal)
  if (recorder === null) return null
  const lines = await stops.readTerminalLog(account, day.replaceAll('-', ''), signal)
  return { recorder, log: lines === null ? null : { day, lines }, localOffsetMinutes: localOffsetOn(day) }
}

/** His clock's offset on that day, at its noon: the log is written on his wall clock (D-373). Here, so the engine stays pure. */
function localOffsetOn(day: string): number {
  return -new Date(`${day}T12:00:00`).getTimezoneOffset()
}

export const DAY_SYNC_PATH = '/day-sync'

export type DaySyncAppType = ReturnType<typeof daySyncRoutes>
