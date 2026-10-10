import { Hono } from 'hono'

import { brokerClockFrom, measurementOf, type BrokerClock } from '../../shared/broker-clock.ts'
import { clockBasis, type Measurement } from '../../shared/clock-history.ts'
import { kindFilledFrom } from '../../shared/card-kinds/index.ts'
import { dealOffersFor, type DealOffer } from '../../shared/deal-offers.ts'
import { LocalDaySchema } from '../../shared/schemas/primitives.ts'
import type { DealsReading } from '../../shared/schemas/deal.ts'
import { bindingOf, type Binding } from '../../shared/terminal-fill.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { ticketsHeldBy } from '../repository/card-refusals.ts'
import { listInstruments } from '../repository/instruments.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { recordMeasuredClock } from './record-clock.ts'

/**
 * **What MetaTrader's history says, and what the journal would make of each deal** (day 21).
 *
 * Its own file rather than another route in `terminal.ts`, which is 205 lines against a 250 ceiling
 * (D-141) — and the seam is real: that file is about one instrument's figures, this is about
 * executions.
 *
 * ## The verdict is computed HERE, not in the client
 *
 * The same reason the confirm routes re-decide rather than trust what they are sent: the screen that
 * offers a control computed its verdict from a read that is already seconds old, and the next thing
 * that happens is a write. A client that decided for itself would also be a second place where
 * `tradeFillFor`'s rules live.
 *
 * ## What it reads, and what it refuses to depend on
 *
 * One connector call, whose account rides on the same lock as the deals (D-260's rule applied to a
 * second pair of facts), plus two repository reads. **The window is generous and never depends on the
 * clock**: a deal's membership of this list is decided by whole seconds either side of the day he is
 * on, and which day it belongs to is still his — a fill never moves a card between days (§5).
 */

/** His day, plus a day either side, in whole seconds on the broker's clock. */
const DAY_SECONDS = 24 * 60 * 60

/**
 * **Built from `Date.UTC`, deliberately.**
 *
 * The bounds are not instants and must not be computed as though they were: they are the broker's own
 * clock, which is encoded as if it were UTC. Going through local time here would shift the window by
 * this machine's offset — harmless today, because the window is a day wider than it needs to be in both
 * directions, and still the wrong arithmetic to leave in a file about broker clocks.
 */
export function dealWindowFor(day: string): { from: number; to: number } {
  const midnight = brokerMidnight(day)
  return { from: midnight - DAY_SECONDS, to: midnight + 2 * DAY_SECONDS }
}

/**
 * **Every day since the account opened** (day 23B-2, "sync what's missing" and the reconciliation's causes): from the
 * broker midnight a day before `opened_on` — the same day's margin as `dealWindowFor` — to two days past now. Now is
 * read on the host's clock and the bound is the broker's, so the end is two days wide: the broker's clock is hours
 * ahead of UTC, never days, and a deal stamped in the future is not one this window must exclude.
 */
export function historyWindowFor(openedOn: string, now: Date): { from: number; to: number } {
  return { from: brokerMidnight(openedOn) - DAY_SECONDS, to: Math.floor(now.getTime() / 1000) + 2 * DAY_SECONDS }
}

/**
 * **Whether a read from `window.from` holds the day the account opened** (23B-4; the exact-sum rule, `openingDeposits`).
 * "Sync what's missing" always does. A day sync does on the opening day's tab and the next one — the window starts a
 * broker day before the tab — and on no later tab, where "before the first trade" could only mean the first trade of
 * three days. The next tab misses only the stretch of his first local day before the broker's midnight (half an hour at
 * +03:00); an opening deposit made in it would make the sum fail, which offers the rows unticked — never covers one.
 */
export function readsTheOpening(window: { readonly from: number }, openedOn: string): boolean {
  return window.from <= brokerMidnight(openedOn)
}

function brokerMidnight(day: string): number {
  const [year = 0, month = 0, date = 0] = day.split('-').map(Number)
  return Date.UTC(year, month - 1, date) / 1000
}

/**
 * **How many balance rows fall on this day — not in the window** (day 23A, Addendum B).
 *
 * The window is three days wide so that membership never depends on the clock (D-282); a count of the
 * window's deposits would put yesterday's on today's tab. The day here is the broker's, `[midnight,
 * midnight + 1 d)` on its own clock, as the spec words it — the same clock the stamps are on, so no
 * offset is applied and none can be wrong.
 */
export function balanceDealsOnDay(day: string, stamps: readonly number[]): number {
  const midnight = brokerMidnight(day)
  return stamps.filter((stamp) => stamp >= midnight && stamp < midnight + DAY_SECONDS).length
}

/**
 * One deal beside what the journal would do with it, and the join that pairs each with its opening
 * order, both live in `shared/deal-offers.ts` (21C) — a rule, not a property of this route, and one the
 * e2e's stub has to be able to reach without importing a server file.
 */

export interface DealsAnswer {
  readonly connector_url: string | null
  readonly reading: DealsReading
  /** Null unless the deals were read — there is nothing to judge otherwise. */
  readonly binding: Binding | null
  readonly clock: BrokerClock | null
  /** The stored measurement the offers were placed by, when this read could not measure the clock (D-380). */
  readonly clock_from: Measurement | null
  readonly offers: readonly DealOffer[]
  /** The window asked for, so a test can assert which one was read rather than believe it (§7's banner). */
  readonly window: { from: number; to: number }
  /** Deposits and withdrawals on this broker day; null unless the deals were read. */
  readonly balance_deals_on_day: number | null
}

export function terminalDealsRoutes(source: TerminalSource, db: Db, now: () => Date = () => new Date()) {
  return new Hono().get('/', async (c) => {
    const day = LocalDaySchema.safeParse(c.req.query('day'))
    if (!day.success) return c.json({ error: 'a day is needed, as YYYY-MM-DD' } as const, 400)

    const accountId = c.req.query('account')
    const account = accountId === undefined ? null : getAccount(db, accountId)
    if (account === null) return c.json({ error: 'not found' } as const, 404)

    const window = dealWindowFor(day.data)
    const reading = await source.readDeals(window.from, window.to, c.req.raw.signal)
    if (reading.state !== 'present') {
      return c.json({ connector_url: source.url, reading, binding: null, clock: null, clock_from: null, offers: [], window, balance_deals_on_day: null })
    }

    /**
     * **The binding is judged here and the offers are still computed.** A mismatch refuses the *fill*,
     * which is the write, and the panel is what says so — D-244's refusal belongs on the control, not on
     * the reading. Computing the list anyway means the screen can show him *which* account's history he
     * is looking at beside *which* account he is in, which is the whole of why that refusal exists.
     */
    const binding = bindingOf(account.mt5_account_number, reading.snapshot.account.number)
    const clock = brokerClockFrom(reading.snapshot.clock)
    recordMeasuredClock(db, account, reading.snapshot, now()) // the clock's history, before 10-25 (23B-3)
    const instruments = listInstruments(db)

    /**
     * Which kind a `DEAL:` row opens is the registry's answer, never a literal here (D-254, rule 7) —
     * so the tickets already spoken for are read for that kind rather than for one this file names.
     */
    const filled = kindFilledFrom('DEAL', 'opening')
    const taken = filled === null ? [] : ticketsHeldBy(db, account.id, filled.id)

    // Each deal placed by the offset of its own date, with the measurement just kept among them (23B-5, D-358).
    const kept = listOffsetsFor(db, account.id, reading.snapshot.account.number)
    const offers = dealOffersFor(reading.snapshot, instruments, taken, kept)
    // The stored measurement the offers were placed by, when this read could not measure the clock (D-380).
    const clock_from = clockBasis(kept, measurementOf(reading.snapshot.clock))?.storedFrom ?? null

    const balance_deals_on_day = balanceDealsOnDay(day.data, reading.snapshot.balance_deal_times)

    return c.json({ connector_url: source.url, reading, binding, clock, clock_from, offers, window, balance_deals_on_day })
  })
}

export const TERMINAL_DEALS_PATH = '/deals'

export type TerminalDealsAppType = ReturnType<typeof terminalDealsRoutes>
