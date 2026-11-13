import { createServer, type Server } from 'node:http'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { Deal, DealsSnapshot } from '../../shared/schemas/deal.ts'
import { createAccount } from '../repository/accounts.ts'
import { applyDaySyncWrites } from '../repository/card-batch.ts'
import { createCard, getCard, listCardsByDay } from '../repository/cards.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { makeAccount, makeCardOfKind, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import type { DaySyncAnswer } from './day-sync.ts'
import { mountTerminal } from './terminal.ts'
import type { BarsSource } from '../terminal/bars-source.ts'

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
// No balance rows: these cases are about deals. His ten real deposits would fall after this synthetic 10-05 trade and so
// be new money, ten `#balance` rows — `balance-rows.test.ts` and the reconciliation's acceptance hold that (23B-4).
const TWO_DAYS: DealsSnapshot = { ...DEALS, deals: [BEFORE, OPEN, CLOSE], orders: [], balance_deals: [], balance_deal_times: [] }

async function journal(snapshot: DealsSnapshot = TWO_DAYS, now?: () => Date, bars?: BarsSource) {
  fake = createServer((request, response) => {
    asked.push(request.url ?? '')
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(snapshot))
  })
  const source: TerminalSource = connectorAt(`http://127.0.0.1:${String(await listenFetchable(fake))}`)
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, source, temp.db, now, undefined, bars)
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: HIS_LOGIN, opened_on: '2026-10-05' }))

  const preview = async (): Promise<DaySyncAnswer> =>
    (await (await app.request(`/api/terminal/missing-sync?account=${account.id}`)).json()) as DaySyncAnswer
  const apply = (fingerprint: string | null, ticked: string[], linked: string[] = []) =>
    app.request('/api/terminal/missing-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: account.id, fingerprint, ticked, linked }),
    })
  const on = (day: string): Card[] => listCardsByDay(temp.db, account.id, day)
  return { account, preview, apply, on }
}

const rowsOf = (answer: DaySyncAnswer) => (answer.proposal?.ok === true ? answer.proposal.rows : [])

describe('sync what is missing', () => {
  /**
   * GREEN-4 (D-983; data-integrity-reviewer's ask): a trade written before 0069 takes its order type on the read that
   * opens the panel, before the journal's facts are read — so the confirm meets the preview's fingerprint. Red-proof,
   * against this file alone: the fill moved below the proposal in `readMissing` — the confirm was a 409.
   */
  it('stamps an older trade’s order type on the read, and the confirm still meets its fingerprint', async () => {
    const filled: DealsSnapshot = {
      ...TWO_DAYS,
      deals: [deal({ ticket: 'DEAL:900000011', order: 900_000_010, position_id: 900_000_010, broker_time_unix: MIDNIGHT + 43_800 })],
      orders: [{
        ticket: 'ORDER:900000010', symbol: 'XAUUSD', placed_type: 'BUY_LIMIT', direction: 'LONG', state: 'FILLED', setup_unix: MIDNIGHT + 43_200,
        done_unix: MIDNIGHT + 43_800, position_id: 900_000_010, volume_lots_hundredths: 1, price_scale: 100, entry_scaled: 414_000, stop_scaled: 413_500, target_scaled: 415_000,
      }],
    }
    const { account, preview, apply } = await journal(filled)
    const trade = createCard(temp.db, makeTradeCard(account.id, {
      day: '2026-10-06', occurred_at: '2026-10-06T12:40:00+03:30', mt5_ticket: 'DEAL:900000011', mt5_broker_time: '2026-10-06T12:10:00', body: '',
    }), { by: 'owner' })
    const seen = await preview()
    expect(getCard(temp.db, trade.id)?.order_type).toBe('LIMIT')
    expect(seen.proposal?.ok === true && seen.proposal.plan_links.map((link) => link.card)).toEqual([{ card_id: trade.id, updated_at: getCard(temp.db, trade.id)?.updated_at }])
    expect((await apply(seen.fingerprint, ['ORDER:900000010'])).status).toBe(201)
  })

  /**
   * UX-5 (0028, D-498): the read that opens the panel fills the closed volume of every result already in the journal,
   * on whichever day — there is nothing to confirm. Red-proof, against this file alone: the GET's fill removed.
   */
  it('fills a blank closed volume on a result already written, by the read alone', async () => {
    const { preview, apply, on } = await journal()
    const seen = await preview()
    expect((await apply(seen.fingerprint, rowsOf(seen).map((row) => row.ticket))).status).toBe(201)
    expect(on('2026-10-06').map((card) => card.closed_volume_lots_hundredths)).toEqual([CLOSE.volume_lots_hundredths])
    temp.db.prepare('UPDATE cards SET closed_volume_lots_hundredths = NULL').run()

    expect(rowsOf(await preview())).toEqual([])
    expect(on('2026-10-06').map((card) => card.closed_volume_lots_hundredths)).toEqual([CLOSE.volume_lots_hundredths])
    expect(on('2026-10-05').map((card) => card.closed_volume_lots_hundredths)).toEqual([null])
  })

  /**
   * **One deal the connector refused holds back its own position and nothing else** (D-518; FeneFX-96938, 2026-10-13,
   * where one volume refused every row). Through the real source, as the connector answers it: the refused deal is
   * not among `deals`, its sibling still is, and the journal holds the sibling back too.
   */
  it('names a deal the connector refused, offers the other position whole, and writes nothing of the refused one', async () => {
    const otherIn = deal({ ticket: 'DEAL:900000011', order: 900_000_011, position_id: 779, volume_lots_hundredths: 368, broker_time_unix: MIDNIGHT + 3_600 })
    const otherOut = deal({ ticket: 'DEAL:900000012', order: 900_000_012, position_id: 779, deal_type: 'SELL', entry: 'OUT', volume_lots_hundredths: 184, profit_minor: 25_905, broker_time_unix: MIDNIGHT + 7_200 })
    const detail = 'volume 0.015 lots is not a whole hundredth of a lot'
    const { preview, apply, on } = await journal({
      ...TWO_DAYS, deals: [OPEN, otherIn, otherOut],
      deals_refused: [{ ticket: CLOSE.ticket, symbol: 'XAUUSD', position_id: CLOSE.position_id, broker_time_unix: CLOSE.broker_time_unix, detail }],
    })
    const seen = await preview()
    expect(rowsOf(seen).map((row) => row.ticket)).toEqual(['DEAL:900000011', 'DEAL:900000012'])
    expect(seen.proposal?.ok === true ? seen.proposal.refused : []).toEqual([
      { ticket: CLOSE.ticket, symbol: 'XAUUSD', refusal: { reason: 'deal-unconvertible', detail } },
    ])

    expect((await apply(seen.fingerprint, rowsOf(seen).map((row) => row.ticket))).status).toBe(201)
    expect(on('2026-10-05')).toEqual([])
    expect(on('2026-10-06').map((card) => [card.kind, card.mt5_ticket, card.volume_lots_hundredths ?? card.closed_volume_lots_hundredths])).toEqual([
      ['TRADE', 'DEAL:900000011', 368], ['RESULT', 'DEAL:900000012', 184],
    ])
  })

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

  /**
   * **The trade a confirm closes takes how far it went** (EXIT-PRICE part 2, D-477) — the day sync's pass, here too.
   * In at 4140.00 at noon on 10-05, out at 4140.00 at noon on 10-06: 1438 whole minutes between, 12:01 … 11:59.
   */
  it('fills the excursion of the trade whose close it wrote, across the two days', async () => {
    const asked: [string, number, number][] = []
    const bars: BarsSource = {
      readBars: (symbol, from, to) => (asked.push([symbol, from, to]), Promise.resolve({
        state: 'present', snapshot: { symbol, timeframe: 'M1', price_scale: 100, bars: [{ time: MIDNIGHT, high_scaled: 415_775, low_scaled: 413_210 }] },
      })),
    }
    const { preview, apply, on } = await journal(TWO_DAYS, undefined, bars)
    expect((await apply((await preview()).fingerprint, ['DEAL:900000001', 'DEAL:900000002'])).status).toBe(201)
    expect(on('2026-10-05')[0]).toMatchObject({ mfe_price_scaled: 415_775, mae_price_scaled: 413_210, avg_exit_price_scaled: 414_000, excursion_timeframe: 'M1' })
    expect(asked).toEqual([['XAUUSD', MIDNIGHT - 43_200 + 60, MIDNIGHT + 43_200 - 60]])
  })

  it('puts each card after the last one already on its own day', async () => {
    const { account, preview, apply, on } = await journal()
    createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.NOTE, { day: '2026-10-06', sort_index: 7 }), { by: 'owner' })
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
    createCard(temp.db, makeTradeCard(account.id, { day: '2026-10-05', mt5_ticket: 'DEAL:900000001' }), { by: 'owner' })
    expect((await apply(seen.fingerprint, ['DEAL:900000002'])).status).toBe(409)
    expect(on('2026-10-06')).toEqual([])
  })

  /** A refusal on the second day's card leaves the first day's unwritten: one confirm is one transaction (§2). */
  it('leaves nothing on the first day when the second day’s card is refused', async () => {
    const { account, on } = await journal()
    createCard(temp.db, makeTradeCard(account.id, { day: '2026-10-04', mt5_ticket: 'DEAL:2' }), { by: 'owner' })
    const first = makeTradeCard(account.id, { day: '2026-10-05', mt5_ticket: 'DEAL:1' })
    const second = makeTradeCard(account.id, { day: '2026-10-06', mt5_ticket: 'DEAL:2' })
    expect(() => applyDaySyncWrites(temp.db, [{ create: first }, { create: second }], AT)).toThrow(/DEAL:2 is already on a #trade/)
    expect([...on('2026-10-05'), ...on('2026-10-06')]).toEqual([])
  })

  /**
   * **A trade synced onto a past day freezes that day's starting balance, never today's** (owner's ruling, 23B-3).
   * Opening 10,000.00; a loss he typed on 10-07 of 1,000.00. The 10-05 trade started from 10,000.00; a second trade, on
   * 10-06, from 10,000.00 less the first's 0.07 commission — a card the same confirm writes, a day earlier. "Now" would
   * have frozen 9,000.00 on both. Red with `withDenominators` removed from the plan (`server/domain/sync-plan.ts`).
   */
  it('freezes each past day’s starting balance on the trades it writes there, counting what the same confirm adds', async () => {
    const OPEN_10_06 = deal({ ticket: 'DEAL:900000004', order: 900_000_004, position_id: 779, commission_minor: -9, broker_time_unix: MIDNIGHT + 3_600 })
    const { account, preview, apply, on } = await journal({ ...TWO_DAYS, deals: [BEFORE, OPEN, CLOSE, OPEN_10_06] })
    createCard(temp.db, makeResultCard(account.id, { day: '2026-10-07', occurred_at: '2026-10-07T12:00:00+03:30', profit_minor: 0, loss_minor: 100_000 }), { by: 'owner' })
    const seen = await preview()
    expect((await apply(seen.fingerprint, ['DEAL:900000001', 'DEAL:900000002', 'DEAL:900000004'])).status).toBe(201)

    const frozen = (day: string, ticket: string) => on(day).find((card) => card.mt5_ticket === ticket)?.balance_at_plan_minor
    expect(frozen('2026-10-05', 'DEAL:900000001')).toBe(1_000_000)
    expect(frozen('2026-10-06', 'DEAL:900000004')).toBe(999_993)
  })

  /**
   * **A cost the same confirm fills onto a card he typed counts in a later day's start** (`data-integrity-reviewer`'s
   * NOTE, 23B-3). His #trade of 10-05 has no ticket and no commission; linking the deal fills the 0.07 into it (a blank,
   * R-a), and the 10-06 trade the same confirm writes starts from 10,000.00 less that 0.07. Red with the fill left out of
   * the projected journal.
   */
  it('counts a cost the same confirm fills onto a typed card in a later day’s start', async () => {
    const OPEN_10_06 = deal({ ticket: 'DEAL:900000004', order: 900_000_004, position_id: 779, commission_minor: -9, broker_time_unix: MIDNIGHT + 3_600 })
    const { account, preview, apply, on } = await journal({ ...TWO_DAYS, deals: [BEFORE, OPEN, CLOSE, OPEN_10_06] })
    const typed = createCard(temp.db, makeTradeCard(account.id, {
      day: '2026-10-05', occurred_at: '2026-10-05T12:35:00+03:30', volume_lots_hundredths: 1, mt5_ticket: null, commission_minor: null,
    }), { by: 'owner' })
    const seen = await preview()
    expect(rowsOf(seen).find((row) => row.ticket === 'DEAL:900000001')?.twin?.card_id).toBe(typed.id)
    expect((await apply(seen.fingerprint, ['DEAL:900000004'], ['DEAL:900000001'])).status).toBe(201)

    expect(on('2026-10-05').find((card) => card.id === typed.id)?.commission_minor).toBe(-7)
    expect(on('2026-10-06').find((card) => card.mt5_ticket === 'DEAL:900000004')?.balance_at_plan_minor).toBe(999_993)
  })

  /**
   * **A card of today, written beside cards of earlier days, freezes the balance as the write leaves it** — what a form
   * save right after the confirm would freeze (`data-integrity-reviewer`'s MODERATE, 23B-3). Today is 10-06: the 10-05
   * trade (−0.07) and the 10-06 close (+4.93 net) are in the same confirm, so the 10-06 trade freezes 10,004.86 — not
   * 10,000.00, and not its own −0.09 either. Red with today's card left on `'now'`.
   */
  it('freezes a card of today at the balance the same confirm leaves, itself left out', async () => {
    const OPEN_10_06 = deal({ ticket: 'DEAL:900000004', order: 900_000_004, position_id: 779, commission_minor: -9, broker_time_unix: MIDNIGHT + 3_600 })
    const today = () => new Date('2026-10-06T18:00:00+03:30')
    const { preview, apply, on } = await journal({ ...TWO_DAYS, deals: [BEFORE, OPEN, CLOSE, OPEN_10_06] }, today)
    const seen = await preview()
    expect((await apply(seen.fingerprint, ['DEAL:900000001', 'DEAL:900000002', 'DEAL:900000004'])).status).toBe(201)
    expect(on('2026-10-05').find((card) => card.mt5_ticket === 'DEAL:900000001')?.balance_at_plan_minor).toBe(1_000_000)
    expect(on('2026-10-06').find((card) => card.mt5_ticket === 'DEAL:900000004')?.balance_at_plan_minor).toBe(1_000_486)
  })

  it('is a 404 for an account that does not exist', async () => {
    await journal()
    const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
    mountTerminal(app, connectorAt('http://127.0.0.1:9'), temp.db)
    expect((await app.request('/api/terminal/missing-sync?account=nobody')).status).toBe(404)
  })
})
