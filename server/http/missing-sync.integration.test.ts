import { createServer, type Server } from 'node:http'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { Deal, DealsSnapshot } from '../../shared/schemas/deal.ts'
import { createAccount } from '../repository/accounts.ts'
import { applyDaySyncWrites } from '../repository/card-batch.ts'
import { createCard, listCardsByDay } from '../repository/cards.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { makeAccount, makeCardOfKind, makeTradeCard } from '../test-support/fixtures.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import type { DaySyncAnswer } from './day-sync.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **"Sync what's missing": every day since the account opened, one preview, one confirm** (day 23B-2). Written
 * before the apply learned to write on more than one day (`scope-warden`: the thing at risk is a card on the wrong
 * day, or a write that is not all-or-nothing). The day sync's own cases (`day-sync.integration.test.ts`) are the
 * regression net and are unchanged.
 */

let temp: TempDb
let fake: Server | null = null
const asked: string[] = []
const originalTz = process.env.TZ

beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})
beforeEach(() => {
  temp = makeTempDb()
  asked.length = 0
})
afterEach(async () => {
  temp.cleanup()
  if (fake !== null) await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
  fake = null
})

const HIS_LOGIN = 53_196_379
const AT = '2026-10-08T12:00:00+03:30'
/** The broker's 10-06 midnight, on its own clock encoded as UTC. */
const MIDNIGHT = 1_791_244_800
const DAY_SECONDS = 86_400

const deal = (overrides: Partial<Deal>): Deal => ({
  ticket: 'DEAL:900000001', order: 900_000_001, position_id: 777, symbol: 'XAUUSD', deal_type: 'BUY',
  entry: 'IN', price_scale: 100, price_scaled: 414_000, volume_lots_hundredths: 1, commission_minor: -7,
  swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: MIDNIGHT - 43_200, ...overrides,
})
/** Opened at noon on 10-05, closed at noon on 10-06 — and one older trade, on 10-03, before the account opened. */
const OPEN = deal({})
const CLOSE = deal({ ticket: 'DEAL:900000002', order: 900_000_002, deal_type: 'SELL', entry: 'OUT', profit_minor: 500, broker_time_unix: MIDNIGHT + 43_200 })
const BEFORE = deal({ ticket: 'DEAL:900000003', order: 900_000_003, position_id: 778, broker_time_unix: MIDNIGHT - 3 * DAY_SECONDS + 43_200 })
const TWO_DAYS: DealsSnapshot = { ...DEALS, deals: [BEFORE, OPEN, CLOSE], orders: [] }

async function journal(snapshot: DealsSnapshot = TWO_DAYS) {
  fake = createServer((request, response) => {
    asked.push(request.url ?? '')
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(snapshot))
  })
  const source: TerminalSource = connectorAt(`http://127.0.0.1:${String(await listenFetchable(fake))}`)
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, source, temp.db)
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: HIS_LOGIN, opened_on: '2026-10-05' }))

  const preview = async (): Promise<DaySyncAnswer> =>
    (await (await app.request(`/api/terminal/missing-sync?account=${account.id}`)).json()) as DaySyncAnswer
  const apply = (fingerprint: string | null, ticked: string[]) =>
    app.request('/api/terminal/missing-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: account.id, fingerprint, ticked }),
    })
  const on = (day: string): Card[] => listCardsByDay(temp.db, account.id, day)
  return { account, preview, apply, on }
}

const rowsOf = (answer: DaySyncAnswer) => (answer.proposal?.ok === true ? answer.proposal.rows : [])

describe('sync what is missing', () => {
  it('reads from the broker midnight before the day the account opened', async () => {
    const { preview } = await journal()
    await preview()
    const from = new URL(asked[0] ?? '', 'http://x').searchParams.get('from')
    expect(Number(from)).toBe(MIDNIGHT - 2 * DAY_SECONDS)
  })

  it('proposes each fact on its own day, from the day the account opened — nothing before it', async () => {
    const { preview } = await journal()
    expect(rowsOf(await preview()).map((row) => [row.ticket, row.day, row.choice])).toEqual([
      ['DEAL:900000001', '2026-10-05', 'write'],
      ['DEAL:900000002', '2026-10-06', 'write'],
    ])
  })

  it('writes the trade on its day and the result on the next, settling it, in one confirm', async () => {
    const { preview, apply, on } = await journal()
    const seen = await preview()
    expect((await apply(seen.fingerprint, ['DEAL:900000001', 'DEAL:900000002'])).status).toBe(201)

    const [trade] = on('2026-10-05')
    const [result] = on('2026-10-06')
    expect([trade?.kind, trade?.mt5_ticket, trade?.occurred_at]).toEqual(['TRADE', 'DEAL:900000001', '2026-10-05T12:30:00+03:30'])
    expect([result?.kind, result?.mt5_ticket, result?.settles_card_id, result?.profit_minor]).toEqual([
      'RESULT', 'DEAL:900000002', trade?.id, 493,
    ])
    expect(rowsOf(await preview())).toEqual([])
  })

  it('puts each card after the last one already on its own day', async () => {
    const { account, preview, apply, on } = await journal()
    createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.NOTE, { day: '2026-10-06', sort_index: 7 }))
    const seen = await preview()
    expect((await apply(seen.fingerprint, ['DEAL:900000001', 'DEAL:900000002'])).status).toBe(201)
    expect(on('2026-10-05').map((card) => card.sort_index)).toEqual([0])
    expect(on('2026-10-06').map((card) => [card.kind, card.sort_index])).toEqual([['NOTE', 7], ['RESULT', 8]])
  })

  it('refuses the result chosen without the trade row of the day before, and writes nothing', async () => {
    const { preview, apply, on } = await journal()
    const response = await apply((await preview()).fingerprint, ['DEAL:900000002'])
    expect(response.status).toBe(400)
    expect([...on('2026-10-05'), ...on('2026-10-06')]).toEqual([])
  })

  it('refuses a confirm made against a preview that is no longer true', async () => {
    const { account, preview, apply, on } = await journal()
    const seen = await preview()
    createCard(temp.db, makeTradeCard(account.id, { day: '2026-10-05', mt5_ticket: 'DEAL:900000001' }))
    expect((await apply(seen.fingerprint, ['DEAL:900000002'])).status).toBe(409)
    expect(on('2026-10-06')).toEqual([])
  })

  /** A refusal on the second day's card leaves the first day's unwritten: one confirm is one transaction (§2). */
  it('leaves nothing on the first day when the second day’s card is refused', async () => {
    const { account, on } = await journal()
    createCard(temp.db, makeTradeCard(account.id, { day: '2026-10-04', mt5_ticket: 'DEAL:2' }))
    const first = makeTradeCard(account.id, { day: '2026-10-05', mt5_ticket: 'DEAL:1' })
    const second = makeTradeCard(account.id, { day: '2026-10-06', mt5_ticket: 'DEAL:2' })
    expect(() => applyDaySyncWrites(temp.db, [{ create: first }, { create: second }], AT)).toThrow(/DEAL:2 is already on a #trade/)
    expect([...on('2026-10-05'), ...on('2026-10-06')]).toEqual([])
  })

  it('is a 404 for an account that does not exist', async () => {
    await journal()
    const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
    mountTerminal(app, connectorAt('http://127.0.0.1:9'), temp.db)
    expect((await app.request('/api/terminal/missing-sync?account=nobody')).status).toBe(404)
  })
})
