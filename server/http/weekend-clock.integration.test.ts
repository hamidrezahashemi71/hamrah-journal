import { createServer, type Server } from 'node:http'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { listCardsByDay } from '../repository/cards.ts'
import { DEALS_CLOCK_STUCK } from '../test-support/deals-snapshot.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import type { DaySyncAnswer } from './day-sync.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **A weekend read: the clock cannot be measured now** (owner's ruling 2026-10-10, seen live on Saturday; D-380). No
 * quote moves while the market is closed. The latest measurement stored **for this login** stands in, and every row is
 * "clock assumed" with its date. With none stored for this login, the sync is refused as D-321 refused it. Through the
 * real app, against a stand-in connector serving his 10-06 deals with a stuck quote (`DEALS_CLOCK_STUCK`).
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

const DAY = '2026-10-06'
const HIS_LOGIN = 53_196_379
/** His Friday, as `broker_clock_offsets` keeps it: +03:00 on the broker's 10-09. */
const FRIDAY = { broker_day: '2026-10-09', offset_minutes: 180 }

async function weekend(stored: 'his' | 'another-login' | 'none') {
  const snapshot: DealsSnapshot = DEALS_CLOCK_STUCK
  fake = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(snapshot))
  })
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, connectorAt(`http://127.0.0.1:${String(await listenFetchable(fake))}`), temp.db)
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: HIS_LOGIN, opened_on: DAY, initial_balance_minor: 1_000_000 }))
  if (stored !== 'none') {
    // An account rebound since keeps the measurement of the login it was taken on — never this login's.
    recordOffset(temp.db, { account_id: account.id, login: stored === 'his' ? HIS_LOGIN : 53_080_421, ...FRIDAY, measured_at: '2026-10-09T18:00:00+03:30' })
  }
  const preview = async (): Promise<DaySyncAnswer> =>
    (await (await app.request(`/api/terminal/day-sync?day=${DAY}&account=${account.id}`)).json()) as DaySyncAnswer
  const apply = (fingerprint: string | null, ticked: string[]) =>
    app.request('/api/terminal/day-sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: DAY, account: account.id, fingerprint, ticked }),
    })
  const deals = async () =>
    (await (await app.request(`/api/terminal/deals?day=${DAY}&account=${account.id}`)).json()) as {
      clock_from: unknown
      offers: { deal: { ticket: string }; outcome: { ok: boolean; fill?: { clock_assumed: boolean } } }[]
    }
  return { account, preview, apply, deals }
}

describe('the day sync on a weekend', () => {
  it('syncs with his Friday measurement: every row "clock assumed", named by that date, and the confirm writes', async () => {
    const { account, preview, apply } = await weekend('his')
    const seen = await preview()
    if (seen.proposal?.ok !== true) throw new Error(`expected a proposal, got ${JSON.stringify(seen.proposal)}`)
    expect(seen.proposal.clock_from).toEqual(FRIDAY)
    expect(seen.proposal.rows.filter((row) => !row.clock_assumed)).toEqual([])

    expect((await apply(seen.fingerprint, ['DEAL:341997839'])).status).toBe(201)
    expect(listCardsByDay(temp.db, account.id, DAY).map((card) => [card.mt5_ticket, card.occurred_at])).toEqual([
      ['DEAL:341997839', '2026-10-06T12:05:33+03:30'],
    ])
  })

  it('is refused when no measurement was ever stored for this login (D-321)', async () => {
    const { preview } = await weekend('none')
    expect((await preview()).proposal).toMatchObject({ ok: false, refusal: { reason: 'clock' } })
  })

  it('is refused when the only stored measurement was taken on another login', async () => {
    const { preview } = await weekend('another-login')
    expect((await preview()).proposal).toMatchObject({ ok: false, refusal: { reason: 'clock' } })
  })
})

describe('the fill panel on a weekend', () => {
  it('places every offer by his Friday measurement, each "clock assumed", and names it', async () => {
    const { deals } = await weekend('his')
    const answer = await deals()
    expect(answer.clock_from).toEqual(FRIDAY)
    const filled = answer.offers.filter((offer) => offer.outcome.ok)
    expect(filled.length).toBeGreaterThan(0)
    expect(filled.filter((offer) => offer.outcome.fill?.clock_assumed !== true)).toEqual([])
  })

  it('keeps his own time when no measurement of this login is stored — the day-21 fallback', async () => {
    const answer = await (await weekend('another-login')).deals()
    expect(answer.clock_from).toBeNull()
    expect(answer.offers.filter((offer) => offer.outcome.ok && offer.outcome.fill?.clock_assumed === true)).toEqual([])
  })
})
