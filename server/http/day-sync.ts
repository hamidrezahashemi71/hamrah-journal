import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { proposeDaySync } from '../../shared/day-sync/propose.ts'
import type { DaySyncProposal } from '../../shared/day-sync/proposal.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { sideOfDeal, type Deal, type DealsReading, type DealsSnapshot } from '../../shared/schemas/deal.ts'
import { LEAST_PROVING_PROFIT_MINOR } from '../../shared/instrument-definition.ts'
import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { bindingOf } from '../../shared/terminal-fill.ts'
import type { Db } from '../db/connection.ts'
import { daySyncFingerprint } from '../domain/day-sync-fingerprint.ts'
import { getAccount } from '../repository/accounts.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listCardsByDay } from '../repository/cards.ts'
import { readSyncFacts } from '../repository/sync-journal.ts'
import { clockSymbolFor } from '../repository/clock-symbol.ts'
import { NO_BARS, type BarsSource } from '../terminal/bars-source.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { createInstrumentAuto, type AutoConfirmed, type InstrumentAuto } from '../terminal/instrument-auto.ts'
import { NO_STOP_FILES, type StopFileSource } from '../terminal/stop-files.ts'
import type { StopReads } from '../../shared/day-sync/sync-input.ts'
import { fillClosedVolumesOf } from './closed-volume-pass.ts'
import { fillOrderTypesOf } from './order-type-pass.ts'
import { fillClosedExcursions } from './excursion-pass.ts'
import { recordMeasuredClock } from './record-clock.ts'
import { applySync, ChoicesShape } from './sync-apply.ts'
import { SHIPPED_NEW_PLAN_ON_CHART, type NewPlanOnChart } from '../plan-chart/settings-store.ts'
import { dealWindowFor, historyWindowFor, readsTheOpening } from './deal-windows.ts'

/**
 * **"Sync this day with MetaTrader": the preview, and the one confirm that writes it** (day 23A-2,
 * HAMRAH_DAY_SYNC_SPEC §2–§3, D-321, D-322).
 *
 * `GET` reads the terminal and the journal and answers what the sync would write, with a fingerprint of it.
 * `POST` reads both AGAIN, recomputes, and writes the rows he ticked in one transaction — only if the
 * fingerprint is the one he saw. Nothing is written by arriving, on a timer, or in the background (§2), and
 * the rows themselves never come from the client: it sends tickets, the server decides what they mean.
 */

/** The account the terminal is logged in to: what the one-time linking question names (D-244; SYNC-1). */
export interface TerminalLogin {
  readonly number: number
  readonly company: string
}

/**
 * The reading's verdict without the snapshot: the preview needs the state, not the broker's raw rows — and the login
 * it was read from, which is beside the proposal rather than in it so that the fingerprint is of the proposal alone.
 */
export type ReadingState = Exclude<DealsReading, { state: 'present' }> | { state: 'present'; account: TerminalLogin }

export function loginOf(snapshot: DealsSnapshot): TerminalLogin {
  return { number: snapshot.account.number, company: snapshot.account.company }
}

export interface DaySyncAnswer {
  readonly connector_url: string | null
  readonly reading: ReadingState
  /** Null unless MetaTrader was read. */
  readonly proposal: DaySyncProposal | null
  readonly fingerprint: string | null
  /** What the journal confirmed by itself on this read (TERM-1, D-831): the page says so. A 409's answer carries it too — the write is evidence-backed, and stands. */
  readonly confirmed?: readonly AutoConfirmed[]
}

const ApplySchema = z.strictObject({ day: LocalDaySchema, account: IdSchema, ...ChoicesShape })
/** What the passes after a read work from: the login and the deals of this same reading. */
type Read = { readonly login: number; readonly deals: readonly Deal[] }

export function daySyncRoutes(source: TerminalSource, db: Db, now: () => Date = () => new Date(), stops: StopFileSource = NO_STOP_FILES, bars: BarsSource = NO_BARS, auto: InstrumentAuto = createInstrumentAuto({ db, terminal: source }), newPlanOnChart: NewPlanOnChart = SHIPPED_NEW_PLAN_ON_CHART) {
  /** `read` is what the excursion pass works from after a confirm: the login and the deals of this same reading. */
  async function answer(day: string, accountId: string, signal: AbortSignal): Promise<{ readonly account: Account; readonly answer: DaySyncAnswer; readonly read: Read | null } | null> {
    const account = getAccount(db, accountId)
    if (account === null) return null
    const window = dealWindowFor(day)
    const reading = await source.readDeals(window.from, window.to, signal, clockSymbolFor(db, account.id))
    if (reading.state !== 'present') return { account, read: null, answer: { connector_url: source.url, reading, proposal: null, fingerprint: null } }
    recordMeasuredClock(db, account, reading.snapshot, now()) // the clock's history, before 10-25 (23B-3)
    // TERM-1 item 2 (D-831): a proving deal in this read confirms its symbol — before the journal's facts are read, so
    // this very preview prices it and its fingerprint is the one a confirm will meet (`data-integrity-reviewer` N2).
    const confirmed = await confirmFromHistory(account, reading.snapshot, signal)
    // GREEN-4 (D-983): a trade already here takes how its order was placed from this read — before the journal's facts
    // are read, as the clock is: filled after them, it moved a linked trade's `updated_at` between the preview and the
    // confirm, and the confirm met another fingerprint (a 409 for nothing). Blank-only, so the confirm's read writes none.
    fillOrderTypesOf(db, account, { login: reading.snapshot.account.number, deals: reading.snapshot.deals, orders: reading.snapshot.orders }, now())
    // Read before the journal's facts, not among them: nothing may be written between those facts and the proposal —
    // the live guard records on its own timer since 5L-B (`data-integrity-reviewer`).
    const stopReads = await readStops(stops, reading.snapshot.account.number, day, signal) // the recorder and the tab's log (23C-2)

    const proposal = proposeDaySync({
      day,
      openedOn: account.opened_on,
      snapshot: reading.snapshot,
      ...readSyncFacts(db, account, reading.snapshot.account.number), // after the record above, so this read's own clock is kept first (23B-4)
      balanceFacts: { initialBalanceMinor: account.initial_balance_minor, readsTheOpening: readsTheOpening(window, account.opened_on) },
      binding: bindingOf(account.mt5_account_number, reading.snapshot.account.number),
      dayCards: listCardsByDay(db, account.id, day),
      stopReads,
    })
    const read = { login: reading.snapshot.account.number, deals: reading.snapshot.deals }
    return { account, read, answer: { connector_url: source.url, reading: { state: 'present', account: loginOf(reading.snapshot) }, proposal, fingerprint: daySyncFingerprint(proposal), confirmed } }
  }

  /**
   * **Only over the account's whole history** (`data-integrity-reviewer`, S1): a day's window can hold one side of a
   * contradiction and not the other, and a figure judged from half the evidence would be written for good (D-272). So
   * the day's read only says whether to look — a proving deal of the login in it — and the look reads everything.
   */
  async function confirmFromHistory(account: Account, day: DealsSnapshot, signal: AbortSignal): Promise<readonly AutoConfirmed[]> {
    const login = day.account.number
    // Only for a symbol no fill has proved on this account yet: once it is MANUAL, nothing is left to confirm (D-272).
    const proved = new Set(listInstruments(db, account.id).filter((row) => row.value_source === 'MANUAL').map((row) => row.symbol))
    const proving = day.deals.some((deal) => sideOfDeal(deal.entry) === 'closing' && Math.abs(deal.profit_minor) >= LEAST_PROVING_PROFIT_MINOR && !proved.has(deal.symbol))
    if (!proving || account.mt5_account_number !== login) return []
    const window = historyWindowFor(account.opened_on, now())
    const history = await source.readHistory(window.from, window.to, signal)
    // Whole, and this login's: with a deal the connector refused, nothing is judged from the read (D-518).
    if (history.state !== 'present' || history.snapshot.account.number !== login || history.snapshot.deals_refused.length > 0) return []
    return (await auto.look({ account, snapshot: history.snapshot, now: now(), signal })).confirmed
  }

  /**
   * **The broker's own facts still blank on cards already here, filled by the read itself** (UX-5, D-498): a result's
   * closed volume, and a closed trade's excursion (D-477). Run on the preview as well as after a confirm, because a day
   * with nothing to write has no confirm — and with the one-time backfills gone (D-497) that read is the only thing
   * left that can fill them. Neither can fail the sync; neither is his to decide.
   */
  async function fillBlankFacts(account: Account, read: Read, signal: AbortSignal): Promise<void> {
    fillClosedVolumesOf(db, account, read, now())
    await fillClosedExcursions({ db, bars, terminal: source }, { account, ...read, closings: read.deals, now: now(), signal })
  }

  return new Hono()
    .get('/', async (c) => {
      const day = LocalDaySchema.safeParse(c.req.query('day'))
      if (!day.success) return c.json({ error: 'a day is needed, as YYYY-MM-DD' } as const, 400)
      const found = await answer(day.data, c.req.query('account') ?? '', c.req.raw.signal)
      if (found === null) return c.json({ error: 'not found' } as const, 404)
      if (found.read !== null) await fillBlankFacts(found.account, found.read, c.req.raw.signal)
      return c.json(found.answer)
    })

    .post('/', zValidator('json', ApplySchema), async (c) => {
      const body = c.req.valid('json')
      const fresh = await answer(body.day, body.account, c.req.raw.signal)
      if (fresh === null) return c.json({ error: 'not found' } as const, 404)
      const outcome = applySync(db, fresh.account, fresh.answer, body, now(), newPlanOnChart())
      if (outcome.status === 201) {
        // After the sync's own transaction, and never able to fail it: a position closed in this window takes how far
        // it went (EXIT-PRICE part 2, D-477). Awaited, so the day he then reads already shows it.
        if (fresh.read !== null) await fillBlankFacts(fresh.account, fresh.read, c.req.raw.signal)
        return c.json({ written: outcome.written }, 201)
      }
      if (outcome.status === 400) return c.json({ error: outcome.error } as const, 400)
      return c.json({ error: outcome.error, answer: fresh.answer } as const, 409)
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
