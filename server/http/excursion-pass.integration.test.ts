import { createServer, type Server } from 'node:http'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { Deal, DealsSnapshot } from '../../shared/schemas/deal.ts'
import { createAccount } from '../repository/accounts.ts'
import { listCardsByDay } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import type { BarsReading, BarsSource } from '../terminal/bars-source.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { createApp } from './app.ts'
import type { DaySyncAnswer } from './day-sync.ts'
import { createExcursionLook, fillClosedExcursions } from './excursion-pass.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **After a position's last exit its `#trade` takes how far it went** (EXIT-PRICE part 2, D-477) — through the real
 * day sync against a stand-in connector serving his 2026-10-06, and the pass called directly for what a route cannot
 * easily stage.
 *
 * The deals are his; **the bars are made up for the test** — no bar has been read off his terminal by a session
 * (rule 18), and the first real read is his own dry run.
 *
 * Red-proofs, each run against this file alone: the pass left out of the day sync's confirm; the login check left out;
 * the pass letting its error out (the sync answered 500); `closings` ignored; the older-entry read left out; the
 * candidates' `visible('live')` defeated (a deleted trade was written).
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
const NOW = new Date('2026-10-08T12:00:00+03:30')
const BLANK = { mfe_price_scaled: null, mae_price_scaled: null, avg_exit_price_scaled: null, excursion_timeframe: null }
const figuresOf = (card: Card | null | undefined) =>
  card == null ? null : { mfe_price_scaled: card.mfe_price_scaled, mae_price_scaled: card.mae_price_scaled, avg_exit_price_scaled: card.avg_exit_price_scaled, excursion_timeframe: card.excursion_timeframe }

/**
 * The gold 0.01: in 4146.74 at 11:35:33 (…533), out 4152.00 at 11:42:25 (…945). Whole minutes between: 11:36 … 11:41,
 * i.e. bar times 1791286560 … 1791286860. The gold 0.15: in 4173.53 at …973 (minute …960), out 4160.98 at …219
 * (minute …200): bar times 1791298020 … 1791304140.
 */
const SMALL = { ticket: 'DEAL:341997839', from: 1_791_286_560, to: 1_791_286_860 }
const BIG = { ticket: 'DEAL:342074340', from: 1_791_298_020, to: 1_791_304_140 }
const HIS_BARS = [
  { time: 1_791_286_560, high_scaled: 414_910, low_scaled: 414_520 },
  { time: 1_791_286_680, high_scaled: 415_260, low_scaled: 414_800 },
  { time: 1_791_298_020, high_scaled: 417_480, low_scaled: 417_100 },
  { time: 1_791_301_200, high_scaled: 416_900, low_scaled: 416_020 },
]
/** Small: best 4152.60 (a bar above his exit), worst 4145.20, out 4152.00. Big: best 4174.80, worst 4160.20, out 4160.98. */
const SMALL_READ = { mfe_price_scaled: 415_260, mae_price_scaled: 414_520, avg_exit_price_scaled: 415_200, excursion_timeframe: 'M1' }
const BIG_READ = { mfe_price_scaled: 417_480, mae_price_scaled: 416_020, avg_exit_price_scaled: 416_098, excursion_timeframe: 'M1' }

/** A bars source answering from a fixed list, and keeping what it was asked. */
function barsOf(list: typeof HIS_BARS, answer?: () => BarsReading | null): BarsSource & { asked: [string, number, number][] } {
  const asked: [string, number, number][] = []
  return {
    asked,
    readBars(symbol, from, to) {
      asked.push([symbol, from, to])
      return Promise.resolve(answer?.() ?? {
        state: 'present',
        snapshot: { symbol, timeframe: 'M1', price_scale: symbol === 'XAUUSD' ? 100 : 10, bars: list.filter((bar) => bar.time >= from && bar.time <= to) },
      })
    },
  }
}

async function connectorServing(snapshot: DealsSnapshot): Promise<TerminalSource> {
  fake = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(snapshot))
  })
  return connectorAt(`http://127.0.0.1:${String(await listenFetchable(fake))}`)
}

async function journal(bars: BarsSource | undefined, login: number = HIS_LOGIN) {
  const source = await connectorServing(DEALS)
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, source, temp.db, () => NOW, undefined, bars)
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: login, opened_on: DAY, initial_balance_minor: 1_000_000 }))
  /** One preview and one confirm of everything it ticks. */
  const sync = async (): Promise<Response> => {
    const preview = (await (await app.request(`/api/terminal/day-sync?day=${DAY}&account=${account.id}`)).json()) as DaySyncAnswer
    const ticked = (preview.proposal?.ok === true ? preview.proposal.rows : []).filter((row) => row.choice === 'write').map((row) => row.ticket)
    return app.request('/api/terminal/day-sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: DAY, account: account.id, fingerprint: preview.fingerprint, ticked }),
    })
  }
  const trade = (ticket: string): Card | undefined => listCardsByDay(temp.db, account.id, DAY).find((card) => card.mt5_ticket === ticket)
  /**
   * Everything money or R is read from, as text: the month, and the day with its settlements. Not the cards' history
   * (`revision_counts`, FIELD-1E): an excursion filled is rightly a sync revision, and the tests say so on their own.
   */
  const money = async (): Promise<string> => {
    const month = (await (await app.request(`/api/accounts/${account.id}/months/2026-10`)).json()) as Record<string, unknown>
    const day = (await (await app.request(`/api/accounts/${account.id}/days/${DAY}`)).json()) as { cards: Card[] } & Record<string, unknown>
    const strip = (card: Card) => ({ ...card, ...BLANK, updated_at: '' })
    return JSON.stringify({ month, day: { ...day, revision_counts: undefined, cards: day.cards.map(strip) } })
  }
  const history = async (): Promise<unknown> => ((await (await app.request(`/api/accounts/${account.id}/days/${DAY}`)).json()) as { revision_counts: unknown }).revision_counts
  return { app, account, source, sync, trade, money, history }
}

describe('the day sync’s confirm', () => {
  it('fills the two closed trades from their own windows, and leaves the open one alone and unasked', async () => {
    const bars = barsOf(HIS_BARS)
    const { sync, trade } = await journal(bars)
    expect((await sync()).status).toBe(201)

    expect(figuresOf(trade(SMALL.ticket))).toEqual(SMALL_READ)
    expect(figuresOf(trade(BIG.ticket))).toEqual(BIG_READ)
    // US30 `342046468` has no closing deal: no bars are asked for it, and it holds nothing.
    expect(figuresOf(trade('DEAL:342046468'))).toEqual(BLANK)
    expect(bars.asked).toEqual([['XAUUSD', SMALL.from, SMALL.to], ['XAUUSD', BIG.from, BIG.to]])
  })

  it('answers 201 with every card written when the connector is from before /bars — and a later confirm fills them', async () => {
    let answer: BarsReading | null = { state: 'absent', reason: 'route' }
    const bars = barsOf(HIS_BARS, () => answer)
    const { sync, trade, money, history } = await journal(bars)
    expect((await sync()).status).toBe(201)
    expect(figuresOf(trade(SMALL.ticket))).toEqual(BLANK)
    expect(figuresOf(trade(BIG.ticket))).toEqual(BLANK)
    const before = await money()

    // The connector restarted: the same day confirmed again, with nothing new to write.
    answer = null
    expect((await sync()).status).toBe(201)
    expect(figuresOf(trade(SMALL.ticket))).toEqual(SMALL_READ)
    expect(figuresOf(trade(BIG.ticket))).toEqual(BIG_READ)
    // The balance, the day's P/L and every settlement, byte for byte: the four columns are the only thing that moved —
    // and each trade's history says so, one sync revision apiece (FIELD-1E).
    expect(await money()).toBe(before)
    expect(await history()).toEqual({ [trade(SMALL.ticket)?.id ?? '']: 1, [trade(BIG.ticket)?.id ?? '']: 1 })
  })

  /**
   * UX-5 (D-499). A day with nothing to write has no confirm, and the one-time backfill is gone (D-497): the read that
   * opens the panel is the only thing left that can fill a trade whose bars could not be had the first time —
   * `DEAL:342038203`'s case, once the connector answers its one-minute window. Red-proof, against this file alone: the
   * preview's `fillBlankFacts` call removed.
   */
  it('fills a closed trade from the preview alone, when the day has nothing left to confirm', async () => {
    let answer: BarsReading | null = { state: 'absent', reason: 'route' }
    const { app, account, sync, trade } = await journal(barsOf(HIS_BARS, () => answer))
    expect((await sync()).status).toBe(201)
    expect(figuresOf(trade(SMALL.ticket))).toEqual(BLANK)

    answer = null
    expect((await app.request(`/api/terminal/day-sync?day=${DAY}&account=${account.id}`)).status).toBe(200)
    expect(figuresOf(trade(SMALL.ticket))).toEqual(SMALL_READ)
    expect(figuresOf(trade(BIG.ticket))).toEqual(BIG_READ)
  })

  it('never replaces a reading: a second confirm over different bars leaves the first', async () => {
    let list = HIS_BARS
    const bars: BarsSource = { readBars: (symbol, from, to) => barsOf(list).readBars(symbol, from, to) }
    const { sync, trade } = await journal(bars)
    await sync()
    const first = trade(SMALL.ticket)
    expect(figuresOf(first)).toEqual(SMALL_READ)

    list = HIS_BARS.map((bar) => ({ ...bar, high_scaled: 419_999 }))
    expect((await sync()).status).toBe(201)
    expect(trade(SMALL.ticket)).toEqual(first)
  })

  it.each([
    ['no terminal', { state: 'absent', reason: 'terminal' }],
    ['an answer that is not bars', { state: 'unreadable', detail: 'bars.0.high_scaled: expected int' }],
    ['no bars at all for minutes that passed', { state: 'present', snapshot: { symbol: 'XAUUSD', timeframe: 'M1', price_scale: 100, bars: [] } }],
    ['a bar from outside the window asked for', { state: 'present', snapshot: { symbol: 'XAUUSD', timeframe: 'M1', price_scale: 100, bars: [{ time: 1_791_244_800, high_scaled: 419_000, low_scaled: 410_000 }] } }],
    ['bars in another scale', { state: 'present', snapshot: { symbol: 'XAUUSD', timeframe: 'M1', price_scale: 1000, bars: [{ time: 1_791_286_560, high_scaled: 4_149_100, low_scaled: 4_145_200 }] } }],
  ] as const)('writes the sync and leaves the figures blank with %s', async (_label, reading) => {
    const { sync, trade } = await journal(barsOf(HIS_BARS, () => reading as BarsReading))
    expect((await sync()).status).toBe(201)
    expect(trade(SMALL.ticket)).toBeDefined()
    expect(figuresOf(trade(SMALL.ticket))).toEqual(BLANK)
    expect(figuresOf(trade(BIG.ticket))).toEqual(BLANK)
  })

  it('still answers 201 when the bars read throws', async () => {
    const reported: unknown[] = []
    const original = console.error
    console.error = (cause: unknown) => { reported.push(cause) }
    try {
      const { sync, trade } = await journal({ readBars: () => Promise.reject(new Error('bars fell over')) })
      expect((await sync()).status).toBe(201)
      expect(figuresOf(trade(SMALL.ticket))).toEqual(BLANK)
      expect(String(reported[0])).toContain('bars fell over')
    } finally {
      console.error = original
    }
  })

  it('reads nothing when no bars source was wired in', async () => {
    const { sync, trade } = await journal(undefined)
    expect((await sync()).status).toBe(201)
    expect(figuresOf(trade(BIG.ticket))).toEqual(BLANK)
  })
})

describe('the pass, called directly', () => {
  const closings = (deals: readonly Deal[]): Deal[] => deals.filter((deal) => deal.entry === 'OUT')

  /** A journal already synced with no bars: the cards are there, blank. */
  async function synced() {
    const made = await journal(undefined)
    expect((await made.sync()).status).toBe(201)
    return made
  }

  it('writes nothing onto an account bound to another login', async () => {
    const { account, trade } = await synced()
    const bars = barsOf(HIS_BARS)
    const written = await fillClosedExcursions({ db: temp.db, bars }, { account, login: 96_938, deals: DEALS.deals, closings: closings(DEALS.deals), now: NOW })
    expect(written).toBe(0)
    expect(bars.asked).toEqual([])
    expect(figuresOf(trade(SMALL.ticket))).toEqual(BLANK)
  })

  it('reads only the positions among the closings it was given', async () => {
    const { account, trade } = await synced()
    const bars = barsOf(HIS_BARS)
    const onlySmall = DEALS.deals.filter((deal) => deal.ticket === 'DEAL:342001982')
    expect(await fillClosedExcursions({ db: temp.db, bars }, { account, login: HIS_LOGIN, deals: DEALS.deals, closings: onlySmall, now: NOW })).toBe(1)
    expect(figuresOf(trade(SMALL.ticket))).toEqual(SMALL_READ)
    expect(figuresOf(trade(BIG.ticket))).toEqual(BLANK)
    expect(bars.asked).toEqual([['XAUUSD', SMALL.from, SMALL.to]])
  })

  it('does not write a trade he deleted', async () => {
    const { account, trade } = await synced()
    const card = trade(SMALL.ticket)!
    // Its result first: a trade with a settling result is not deleted from under it.
    for (const result of listCardsByDay(temp.db, account.id, DAY).filter((one) => one.settles_card_id === card.id)) deleteCard(temp.db, result.id, NOW.toISOString())
    deleteCard(temp.db, card.id, NOW.toISOString())
    const onlySmall = DEALS.deals.filter((deal) => deal.ticket === 'DEAL:342001982')
    expect(await fillClosedExcursions({ db: temp.db, bars: barsOf(HIS_BARS) }, { account, login: HIS_LOGIN, deals: DEALS.deals, closings: onlySmall, now: NOW })).toBe(0)
    expect(temp.db.prepare('SELECT mfe_price_scaled FROM cards WHERE id = ?').get(card.id)).toEqual({ mfe_price_scaled: null })
  })

  /**
   * A position held from before the synced day's window: the deals in hand hold its close and not its opening. The
   * trade is found by the position it opened, and one read back to its entry brings the opening deal.
   */
  it('reads back to the entry of a trade opened before the deals in hand begin', async () => {
    const { account, trade } = await synced()
    const withoutOpening = DEALS.deals.filter((deal) => deal.ticket !== BIG.ticket)
    const asked: [number, number][] = []
    const terminal: Pick<TerminalSource, 'readHistory'> = {
      readHistory: (from, to) => (asked.push([from, to]), Promise.resolve({ state: 'present', snapshot: DEALS })),
    }
    const onlyBig = DEALS.deals.filter((deal) => deal.ticket === 'DEAL:342133428')
    expect(await fillClosedExcursions({ db: temp.db, bars: barsOf(HIS_BARS), terminal }, { account, login: HIS_LOGIN, deals: withoutOpening, closings: onlyBig, now: NOW })).toBe(1)
    expect(figuresOf(trade(BIG.ticket))).toEqual(BIG_READ)
    // From a minute before its entry (…973) to a minute after the last deal in hand (…219).
    expect(asked).toEqual([[1_791_297_913, 1_791_304_279]])
  })

  it('leaves that trade blank when the read back cannot be made, or answers for another login', async () => {
    const { account, trade } = await synced()
    const withoutOpening = DEALS.deals.filter((deal) => deal.ticket !== BIG.ticket)
    const onlyBig = DEALS.deals.filter((deal) => deal.ticket === 'DEAL:342133428')
    const input = { account, login: HIS_LOGIN, deals: withoutOpening, closings: onlyBig, now: NOW }
    const other: Pick<TerminalSource, 'readHistory'> = { readHistory: () => Promise.resolve({ state: 'present', snapshot: { ...DEALS, account: { ...DEALS.account, number: 96_938 } } }) }
    const absent: Pick<TerminalSource, 'readHistory'> = { readHistory: () => Promise.resolve({ state: 'absent', reason: 'connector' }) }
    for (const terminal of [other, absent, undefined]) {
      expect(await fillClosedExcursions({ db: temp.db, bars: barsOf(HIS_BARS), ...(terminal === undefined ? {} : { terminal }) }, input)).toBe(0)
    }
    expect(figuresOf(trade(BIG.ticket))).toEqual(BLANK)
  })

  it('still reads the second trade when the first one’s bars read throws', async () => {
    const { account, trade } = await synced()
    const reported: unknown[] = []
    let calls = 0
    const bars: BarsSource = { readBars: (symbol, from, to) => ((calls += 1) === 1 ? Promise.reject(new Error('first read fell over')) : barsOf(HIS_BARS).readBars(symbol, from, to)) }
    expect(await fillClosedExcursions({ db: temp.db, bars, report: (cause) => void reported.push(cause) }, { account, login: HIS_LOGIN, deals: DEALS.deals, closings: closings(DEALS.deals), now: NOW })).toBe(1)
    expect(figuresOf(trade(SMALL.ticket))).toEqual(BLANK)
    expect(figuresOf(trade(BIG.ticket))).toEqual(BIG_READ)
    expect(reported.map(String)).toEqual(['Error: excursion of DEAL:341997839: first read fell over'])
  })

  it('for the guard’s tick: the same state is read once, and a changed one again', async () => {
    const { account } = await synced()
    const bars = barsOf(HIS_BARS, () => ({ state: 'absent', reason: 'route' }))
    const look = createExcursionLook({ db: temp.db, bars })
    const input = { account, login: HIS_LOGIN, deals: DEALS.deals, closings: closings(DEALS.deals), now: NOW }
    await look('a', input)
    await look('a', input)
    expect(bars.asked).toHaveLength(2) // the two closed trades, once each
    await look('b', input)
    expect(bars.asked).toHaveLength(4)
  })
})
