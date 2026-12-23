import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { DayContextsView, RecheckAnswer } from '../../shared/schemas/day-context.ts'
import { m5FromM1, type OhlcBar } from '../../shared/sp2l/bars.ts'
import { contextDueAt, proposalOfBars, RECHECK_BARS } from '../../shared/sp2l/context-proposal.ts'
import { createAccount, deleteAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { addContextProposal } from '../repository/context-proposals.ts'
import { addDayContext, listAllDayContexts } from '../repository/day-contexts.ts'
import { getInstrument } from '../repository/instruments.ts'
import type { Watched } from '../signals/pass.ts'
import type { OhlcBarsReading, OhlcBarsSource } from '../terminal/bars-source.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { dayContextRoutes } from './day-context-routes.ts'

/**
 * **«بررسی دوبارهٔ ساختار» over http** (UX-10B item 8, D-1019): the last 102 closed M5 bars measured on his press and stored
 * nowhere; answered only for the watched account's current day that has its 09:30 proposal; and an adoption measured
 * again by the server, everything after the bars are read one synchronous step under one clock reading.
 *
 * Red-proofs, each against this file alone: the forming bucket counted; the day not judged again after the read; the latest
 * call not read again after it; the login not read again after it; a label the bars no longer say; a proposal's accept of
 * another label; the simulator answered; a re-check written with the posted symbol, not its bars'; the latest call judged
 * across symbols (DAY-SYMBOLS-1, plan §8, 6 and 7).
 */
const LOGIN = 96_938
const OFFSET = 180
const DAY = '2026-10-14'
const DAY_START = Date.UTC(2026, 9, 14) / 1000
const brokerAt = (hour: number, minute: number, second = 0): number => DAY_START + hour * 3600 + minute * 60 + second
const instantOf = (brokerUnix: number): Date => new Date((brokerUnix - OFFSET * 60) * 1000)

let temp: TempDb
let accountId: string
let priceScale: number
let clock: Date
let watched: Watched | null
let sim: boolean
let source: OhlcBarsSource

/** M1 bars from 01:00 up to and including the minute `through`, moving `step` a minute: a clean trend either way. */
function session(through: number, step = 10, from = brokerAt(1, 0)): OhlcBar[] {
  const bars: OhlcBar[] = []
  for (let time = from, price = 400_000; time <= through; time += 60, price += step) {
    bars.push({ time, open: price, high: price + Math.max(step, 0) + 1, low: price + Math.min(step, 0) - 1, close: price + step })
  }
  return bars
}

const served = (bars: readonly OhlcBar[]): OhlcBarsSource => ({
  readOhlcBars: (symbol, from, to): Promise<OhlcBarsReading> => Promise.resolve({
    state: 'present',
    snapshot: {
      symbol, timeframe: 'M1', price_scale: priceScale,
      bars: bars.filter((bar) => bar.time >= from && bar.time <= to).map((bar) => ({ time: bar.time, open_scaled: bar.open, high_scaled: bar.high, low_scaled: bar.low, close_scaled: bar.close })),
    },
  }),
})

/** A source that answers only when released, and says when the read has begun — so a test can act during the read. */
function held(inner: OhlcBarsSource) {
  let release = (): void => undefined
  let begun = (): void => undefined
  const gate = new Promise<void>((resolve) => { release = resolve })
  const started = new Promise<void>((resolve) => { begun = resolve })
  const bars: OhlcBarsSource = {
    readOhlcBars: async (symbol, from, to) => {
      begun()
      await gate
      return inner.readOhlcBars(symbol, from, to)
    },
  }
  return { bars, started, release }
}

const routes = () => dayContextRoutes({ db: temp.db, now: () => clock, newId: () => crypto.randomUUID(), recheck: { db: temp.db, bars: source, sim, watched: () => watched } })
const measure = async (day = DAY): Promise<RecheckAnswer> => (await (await routes().request(`/accounts/${accountId}/days/${day}/recheck`)).json()) as RecheckAnswer
const post = (body: unknown) => routes().request(`/accounts/${accountId}/days/${DAY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const adopt = (context: string) => post({ context, note: '', source: 'RECHECK', symbol: 'XAUUSD' })
const proposal = (label: 'UP' | 'DOWN' | 'RANGE' | 'UNKNOWN' = 'UP') => {
  addContextProposal(temp.db, { id: testId('proposal'), account_id: accountId, broker_day: DAY, symbol: 'XAUUSD', label, ratio_bp: label === 'UNKNOWN' ? null : 7_712, move_atr_hundredths: label === 'UNKNOWN' ? null : 1_190, m5_bars: 101, computed_at: '2026-10-14T10:00:04+03:30' })
}

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: DAY, offset_minutes: OFFSET, measured_at: '2026-10-14T09:00:00+03:30' })
  priceScale = getInstrument(temp.db, accountId, 'XAUUSD')?.price_scale ?? 100
  clock = instantOf(brokerAt(14, 2, 30))
  watched = { accountId, login: LOGIN }
  sim = false
  source = served(session(brokerAt(14, 2)))
  proposal()
})
afterEach(() => { temp.cleanup() })

describe('the measurement', () => {
  it('is the morning window’s own count of bars', () => {
    expect(RECHECK_BARS).toBe(102)
  })

  it('reads the last 102 closed M5 bars, never the bucket now forming, and stores nothing', async () => {
    expect(await measure()).toMatchObject({ ok: true, symbol: 'XAUUSD', label: 'UP', m5_bars: 102, through: '14:00' })
    expect(listAllDayContexts(temp.db)).toEqual([])
  })

  it('says the same falling session as DOWN', async () => {
    source = served(session(brokerAt(14, 2), -10))
    expect(await measure()).toMatchObject({ ok: true, label: 'DOWN' })
  })

  it('right after 09:30 reads what the 09:30 proposal read', async () => {
    const morning = session(brokerAt(9, 30))
    source = served(morning)
    clock = instantOf(brokerAt(9, 30, 5))
    const expected = proposalOfBars(m5FromM1(morning.filter((bar) => bar.time <= brokerAt(9, 29)), contextDueAt(DAY_START)))
    if (expected.state !== 'proposed') throw new Error('the morning above is a clean trend')
    expect(await measure()).toMatchObject({ ok: true, label: expected.label, ratio_bp: expected.ratio_bp, move_atr_hundredths: expected.move_atr_hundredths, m5_bars: expected.m5_bars, through: '09:30' })
  })

  it('under 60 closed bars says it cannot say', async () => {
    source = served(session(brokerAt(14, 2), 10, brokerAt(12, 0)))
    expect(await measure()).toMatchObject({ ok: true, label: null, ratio_bp: null, move_atr_hundredths: null })
  })
})

describe('when it gives no reading', () => {
  it.each([
    ['the simulator', () => { sim = true }, 'SIM'],
    ['the guard watching nothing', () => { watched = null }, 'NOT_WATCHED'],
    ['the guard on another account', () => { watched = { accountId: testId('other'), login: LOGIN } }, 'NOT_WATCHED'],
    ['a connector not answering', () => { source = { readOhlcBars: () => Promise.resolve({ state: 'absent', reason: 'connector' }) } }, 'NO_BARS'],
    ['a connector too old', () => { source = { readOhlcBars: () => Promise.resolve({ state: 'absent', reason: 'old_connector' }) } }, 'OLD_CONNECTOR'],
    ['no 09:30 proposal', () => { temp.db.prepare('DELETE FROM context_proposals').run() }, 'NO_PROPOSAL'],
    ['its symbol not defined', () => { temp.db.prepare("DELETE FROM instruments WHERE symbol = 'XAUUSD'").run() }, 'NO_SYMBOL'],
  ])('%s', async (_label, arrange, reason) => {
    arrange()
    expect(await measure()).toEqual({ ok: false, reason })
    expect(listAllDayContexts(temp.db)).toEqual([])
  })

  it('a past day takes none', async () => {
    expect(await measure('2026-10-13')).toEqual({ ok: false, reason: 'NOT_TODAY' })
  })
})

describe('«پذیرفتن»', () => {
  it('writes the server’s own reading, with one instant as both the measured moment and the adoption', async () => {
    const response = await adopt('UP')
    expect(response.status).toBe(200)
    const view = (await response.json()) as DayContextsView
    expect(view.rows).toHaveLength(1)
    expect(view.rows[0]).toMatchObject({ context: 'UP', source: 'RECHECK', symbol: 'XAUUSD' })
    expect(view.rows[0]?.measured_at).toBe(view.rows[0]?.set_at)
    expect(Date.parse(view.rows[0]?.set_at ?? '')).toBe(clock.getTime())
  })

  it('refuses a label the bars no longer say, with the new reading, and writes nothing', async () => {
    const response = await adopt('DOWN')
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ refused: 'RECHECK_CHANGED', recheck: { ok: true, label: 'UP' } })
    expect(listAllDayContexts(temp.db)).toEqual([])
  })

  it('refuses when the reading is «نامعلوم»', async () => {
    source = served(session(brokerAt(14, 2), 10, brokerAt(12, 0)))
    expect((await adopt('UP')).status).toBe(409)
    expect(listAllDayContexts(temp.db)).toEqual([])
  })

  it('refuses when the bars cannot be read, saying why', async () => {
    source = { readOhlcBars: () => Promise.resolve({ state: 'absent', reason: 'connector' }) }
    const response = await adopt('UP')
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ refused: 'RECHECK_UNREAD', recheck: { ok: false, reason: 'NO_BARS' } })
  })

  it('refuses a re-check posted as another symbol than the one its bars are, and writes nothing (D-1216)', async () => {
    const response = await post({ context: 'UP', note: '', source: 'RECHECK', symbol: 'US30' })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'NOT_THE_RECHECKS_SYMBOL' })
    expect(listAllDayContexts(temp.db)).toEqual([])
  })

  it('takes no instant from the browser', async () => {
    expect((await post({ context: 'UP', note: '', source: 'RECHECK', symbol: 'XAUUSD', measured_at: '2026-10-14T10:00:00+03:30' })).status).toBe(400)
  })
})

describe('what can happen while the bars are being read', () => {
  const during = async (act: () => void): Promise<Response> => {
    const read = held(source)
    source = read.bars
    const answer = adopt('UP')
    await read.started
    act()
    read.release()
    return answer
  }

  it('a call he makes meanwhile wins: nothing is adopted over it', async () => {
    const response = await during(() => { addDayContext(temp.db, { id: testId('ctx'), account_id: accountId, day: DAY, context: 'RANGE', set_at: clock.toISOString(), note: '', source: 'OWNER', symbol: 'XAUUSD' }) })
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ refused: 'CALL_CHANGED' })
    expect(listAllDayContexts(temp.db).map((call) => call.source)).toEqual(['OWNER'])
  })

  it('another symbol’s call made meanwhile changes nothing: the re-check is about its own symbol’s calls (D-1218)', async () => {
    const response = await during(() => { addDayContext(temp.db, { id: testId('ctx'), account_id: accountId, day: DAY, context: 'RANGE', set_at: clock.toISOString(), note: '', source: 'OWNER', symbol: 'US30' }) })
    expect(response.status).toBe(200)
    expect(listAllDayContexts(temp.db).map((call) => [call.source, call.symbol])).toEqual([['OWNER', 'US30'], ['RECHECK', 'XAUUSD']])
  })

  it('the broker’s day rolling over refuses it: it is never filed under yesterday', async () => {
    const response = await during(() => { clock = instantOf(DAY_START + 86_400 + 5) })
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ refused: 'NOT_TODAY' })
    expect(listAllDayContexts(temp.db)).toEqual([])
  })

  it('the clock stepping back loses nothing: one instant is both moments', async () => {
    const response = await during(() => { clock = instantOf(brokerAt(14, 1)) })
    expect(response.status).toBe(200)
    const [row] = listAllDayContexts(temp.db)
    expect(row?.measured_at).toBe(row?.set_at)
    expect(Date.parse(row?.set_at ?? '')).toBe(instantOf(brokerAt(14, 1)).getTime())
  })

  it('the clock stepping back behind the day’s latest call refuses it: it would be filed before that call, and never stand', async () => {
    addDayContext(temp.db, { id: testId('ctx'), account_id: accountId, day: DAY, context: 'RANGE', set_at: clock.toISOString(), note: '', source: 'OWNER', symbol: 'XAUUSD' })
    const response = await during(() => { clock = instantOf(brokerAt(14, 1)) })
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ refused: 'CALL_CHANGED' })
    expect(listAllDayContexts(temp.db).map((call) => call.source)).toEqual(['OWNER'])
  })

  it('the account deleted meanwhile is a 404, and nothing is written', async () => {
    const response = await during(() => { deleteAccount(temp.db, temp.mediaRoot, accountId) })
    expect(response.status).toBe(404)
    expect(listAllDayContexts(temp.db)).toEqual([])
  })

  it('MetaTrader moving to another login refuses it: those bars may be another broker’s', async () => {
    const response = await during(() => { watched = { accountId, login: LOGIN + 1 } })
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ refused: 'RECHECK_UNREAD', recheck: { ok: false, reason: 'NOT_WATCHED' } })
    expect(listAllDayContexts(temp.db)).toEqual([])
  })
})

describe('every other call says where it came from', () => {
  it('his press is OWNER', async () => {
    expect((await post({ context: 'RANGE', note: 'رنج شد', source: 'OWNER', symbol: 'XAUUSD' })).status).toBe(200)
    expect(listAllDayContexts(temp.db)[0]).toMatchObject({ source: 'OWNER', measured_at: null })
  })

  it('a proposal’s accept is refused unless it is the day’s proposal', async () => {
    expect((await post({ context: 'DOWN', note: '', source: 'PROPOSAL', symbol: 'XAUUSD' })).status).toBe(409)
    expect(listAllDayContexts(temp.db)).toEqual([])
    expect((await post({ context: 'UP', note: '', source: 'PROPOSAL', symbol: 'XAUUSD' })).status).toBe(200)
    expect(listAllDayContexts(temp.db)[0]).toMatchObject({ context: 'UP', source: 'PROPOSAL', measured_at: null, symbol: 'XAUUSD' })
  })

  it('a proposal’s accept is refused on any symbol but the proposal’s own (D-1216)', async () => {
    const response = await post({ context: 'UP', note: '', source: 'PROPOSAL', symbol: 'US30' })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'NOT_THE_PROPOSALS_SYMBOL' })
    expect(listAllDayContexts(temp.db)).toEqual([])
  })

  it('a call naming no source is refused', async () => {
    expect((await post({ context: 'UP', note: '' })).status).toBe(400)
    expect(listAllDayContexts(temp.db)).toEqual([])
  })
})
