import { createServer, type Server } from 'node:http'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { Measurement } from '../../shared/clock-history.ts'
import type { Deal, DealsSnapshot } from '../../shared/schemas/deal.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { listCardsByDay } from '../repository/cards.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { createApp } from './app.ts'
import type { DaySyncAnswer } from './day-sync.ts'
import type { DealsAnswer } from './terminal-deals.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **A deal is placed by the broker offset valid on its own date** (day 23B-4, acceptance 3; D-348 wired). Alpari's clock
 * is expected to go from +03:00 to +02:00 on 2026-10-25. The read below is taken on broker 10-27 at **+02:00**; the deal
 * was stamped broker **10-23 22:50**, under +03:00. Worked by hand (Tehran is +03:30 all year):
 *
 *   +03:00 → 19:50 UTC → Tehran 23:20 on 10-23   (right)
 *   +02:00 → 20:50 UTC → Tehran 00:20 on 10-24   (one day late — what today's offset alone would file it under)
 *
 * The history is planted the way every read keeps it (`recordOffset`, D-347); the read adds its own 10-27 +02:00.
 */

let temp: TempDb
let fake: Server | null = null
const originalTz = process.env.TZ

beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(async () => {
  temp.cleanup()
  if (fake !== null) await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
  fake = null
})

const HIS_LOGIN = 53_196_379
const brokerUnix = (day: string, time: string): number => Date.parse(`${day}T${time}Z`) / 1000

/** Broker 10-27 12:00 read at +02:00: the quote stamp is two hours ahead of the host's UTC. */
const READ_AT = brokerUnix('2026-10-27', '12:00:00')
const AFTER_THE_CHANGE: DealsSnapshot['clock'] = {
  samples: [{ symbol: 'XAUUSD', quote_time: READ_AT, host_unix_ms: (READ_AT - 7_200) * 1000 }],
  recheck: { symbol: 'XAUUSD', quote_time: READ_AT + 2, host_unix_ms: (READ_AT - 7_198) * 1000 },
}
const NOW = new Date((READ_AT - 7_200) * 1000)

const LATE_DEAL: Deal = {
  ticket: 'DEAL:900000101', order: 900_000_101, position_id: 901, symbol: 'XAUUSD', deal_type: 'BUY', entry: 'IN',
  price_scale: 100, price_scaled: 414_000, volume_lots_hundredths: 1, commission_minor: -7, swap_minor: 0, profit_minor: 0,
  fee_minor: 0, broker_time_unix: brokerUnix('2026-10-23', '22:50:00'),
}
const SNAPSHOT: DealsSnapshot = { ...DEALS, deals: [LATE_DEAL], orders: [], opening_orders: [], balance_deals: [], balance_deal_times: [], clock: AFTER_THE_CHANGE }

/** Measured +03:00 on 10-20 and the Saturday before the change, +02:00 the day after it. */
const ACROSS: readonly Measurement[] = [
  { broker_day: '2026-10-20', offset_minutes: 180 },
  { broker_day: '2026-10-24', offset_minutes: 180 },
  { broker_day: '2026-10-26', offset_minutes: 120 },
]
/** The same with the Saturday missing: 10-23 falls in a gap between two that disagree. */
const GAP: readonly Measurement[] = [
  { broker_day: '2026-10-20', offset_minutes: 180 },
  { broker_day: '2026-10-26', offset_minutes: 120 },
]

async function journal(kept: readonly Measurement[]) {
  fake = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(SNAPSHOT))
  })
  const source: TerminalSource = connectorAt(`http://127.0.0.1:${String(await listenFetchable(fake))}`)
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, source, temp.db, () => NOW)
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: HIS_LOGIN, opened_on: '2026-10-20' }))
  kept.forEach((one, index) => {
    recordOffset(temp.db, { account_id: account.id, login: HIS_LOGIN, ...one, measured_at: `2026-10-${String(20 + index).padStart(2, '0')}T12:00:00+03:30` })
  })

  const missing = async (): Promise<DaySyncAnswer> =>
    (await (await app.request(`/api/terminal/missing-sync?account=${account.id}`)).json()) as DaySyncAnswer
  const daySync = async (day: string): Promise<DaySyncAnswer> =>
    (await (await app.request(`/api/terminal/day-sync?account=${account.id}&day=${day}`)).json()) as DaySyncAnswer
  const fillPanel = async (day: string): Promise<DealsAnswer> =>
    (await (await app.request(`/api/terminal/deals?account=${account.id}&day=${day}`)).json()) as DealsAnswer
  const applyMissing = (fingerprint: string | null, ticked: string[]) =>
    app.request('/api/terminal/missing-sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: account.id, fingerprint, ticked }),
    })
  return { account, missing, daySync, fillPanel, applyMissing }
}

const rowsOf = (answer: DaySyncAnswer) => (answer.proposal?.ok === true ? answer.proposal.rows : [])
const placed = (answer: DaySyncAnswer) =>
  rowsOf(answer).map((row) => ({ ticket: row.ticket, day: row.day, at: row.columns.occurred_at, assumed: row.clock_assumed }))

describe('a deal of broker 10-23 22:50, read on 10-27 after the clock moved', () => {
  it('lands on his 10-23 at 23:20 with the offset measured for its date — not on 10-24', async () => {
    const { missing } = await journal(ACROSS)
    expect(placed(await missing())).toEqual([
      { ticket: 'DEAL:900000101', day: '2026-10-23', at: '2026-10-23T23:20:00+03:30', assumed: false },
    ])
  })

  it('lands on 10-23 between two measurements that disagree, with the earlier offset, and says the clock was assumed', async () => {
    const { missing } = await journal(GAP)
    expect(placed(await missing())).toEqual([
      { ticket: 'DEAL:900000101', day: '2026-10-23', at: '2026-10-23T23:20:00+03:30', assumed: true },
    ])
  })

  it('before any kept measurement it can only use the earliest it has — and says so', async () => {
    const { missing } = await journal([])
    expect(placed(await missing())).toEqual([
      { ticket: 'DEAL:900000101', day: '2026-10-24', at: '2026-10-24T00:20:00+03:30', assumed: true },
    ])
  })

  it('is on the 10-23 tab of the day sync, and not on the 10-24 tab', async () => {
    const { daySync } = await journal(ACROSS)
    expect(placed(await daySync('2026-10-23')).map((row) => row.ticket)).toEqual(['DEAL:900000101'])
    expect(placed(await daySync('2026-10-24'))).toEqual([])
  })

  it('is written on 10-23 — and a later measurement never re-dates the written card', async () => {
    const { account, missing, applyMissing } = await journal(ACROSS)
    const seen = await missing()
    expect((await applyMissing(seen.fingerprint, ['DEAL:900000101'])).status).toBe(201)
    const [written] = listCardsByDay(temp.db, account.id, '2026-10-23')
    expect(written).toMatchObject({ mt5_ticket: 'DEAL:900000101', occurred_at: '2026-10-23T23:20:00+03:30' })

    // A contradicting measurement of 10-23 itself arrives later: the day is now "assumed", and the card stays as written.
    recordOffset(temp.db, { account_id: account.id, login: HIS_LOGIN, broker_day: '2026-10-23', offset_minutes: 120, measured_at: '2026-10-28T09:00:00+03:30' })
    const again = await missing()
    expect(rowsOf(again)).toEqual([])
    expect(again.proposal?.ok === true ? again.proposal.synced.map((row) => row.ticket) : []).toEqual(['DEAL:900000101'])
    expect(listCardsByDay(temp.db, account.id, '2026-10-23')).toEqual([written])
    expect(listCardsByDay(temp.db, account.id, '2026-10-24')).toEqual([])
  })
})

/**
 * **The fill panel places a deal by the offset of its own date too** (day 23B-5, D-353 closed). Until now
 * `dealOffersFor` converted with the read's offset, so a `#trade` filled by hand on 10-27 from the deal of broker
 * 10-23 22:50 opened its form at 00:20 — an hour late, and on the next day. The form's time box is editable and
 * the tab is still his (§5); what this pins is the time the form OPENS with, and that it says when it assumed.
 */
describe('the fill panel, read on 10-27 after the clock moved', () => {
  const offered = (answer: DealsAnswer) =>
    answer.offers.map(({ deal, outcome }) =>
      outcome.ok ? { ticket: deal.ticket, at: outcome.fill.occurred_at, assumed: outcome.fill.clock_assumed } : { ticket: deal.ticket })

  it('opens the 10-23 22:50 deal at his 23:20 on 10-23, with the offset measured for its date', async () => {
    const { fillPanel } = await journal(ACROSS)
    expect(offered(await fillPanel('2026-10-23'))).toEqual([
      { ticket: 'DEAL:900000101', at: '2026-10-23T23:20:00+03:30', assumed: false },
    ])
  })

  it('uses the earlier offset between two measurements that disagree, and says the clock was assumed', async () => {
    const { fillPanel } = await journal(GAP)
    expect(offered(await fillPanel('2026-10-23'))).toEqual([
      { ticket: 'DEAL:900000101', at: '2026-10-23T23:20:00+03:30', assumed: true },
    ])
  })

  it('before any kept measurement it can only use the read’s own offset — and says so', async () => {
    const { fillPanel } = await journal([])
    expect(offered(await fillPanel('2026-10-23'))).toEqual([
      { ticket: 'DEAL:900000101', at: '2026-10-24T00:20:00+03:30', assumed: true },
    ])
  })
})
