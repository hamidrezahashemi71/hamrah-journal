import { describe, expect, it } from 'vitest'

import type { TerminalReading } from '../../shared/schemas/terminal.ts'
import type { QuoteReading, QuoteSource } from '../terminal/quote-source.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { gateCheckOf, gateVerdict, ownerGoFrom, powerOf, readBrokerTime, type BrokerTime, type GateFacts } from './gate-checks.ts'
import { resumeFrom } from './verify.ts'
import { recordsIn } from './verify-history.ts'

/**
 * **The gate refuses beside his trading, and says which** (the owner's ruling of 2026-11-17, GATE-1; D-1011). Fakes only:
 * no case reads his power, his connector or his MetaTrader.
 *
 * Red-proofs, each against this file alone: the battery clause removed from `gateVerdict` (its case red); the terminal
 * clause removed (the open position's case red); the window's comparison removed (09:00's case red). The record's is
 * `verify-run.test.ts`'s, through `runVerify`.
 */
const FLAT: TerminalReading = { state: 'present', snapshot: { ...SNAPSHOT, orders: [], positions: [] } }
const DAY = 1_794_787_200 // 2026-11-16 00:00 on the broker's clock, as MetaTrader encodes it
const at = (h: number, m: number, s = 0): BrokerTime => ({ state: 'measured', broker_unix: DAY + h * 3_600 + m * 60 + s })
const clear: GateFacts = { power: { state: 'ac' }, terminal: FLAT, clock: at(5, 0) }

describe('the gate', () => {
  it('lets a run start on AC, flat, outside his trading hours — and says so', () => {
    const verdict = gateVerdict(clear)
    expect(verdict).toEqual({ refusals: [], unchecked: [] })
    expect(gateCheckOf(verdict, false)).toEqual({ refused: false, lines: ['  on AC, flat, outside his trading hours — the gate may run'], owner_go: [], unchecked: [] })
  })

  it('refuses on battery, naming the charge — and when it cannot tell', () => {
    expect(gateVerdict({ ...clear, power: { state: 'battery', percent: 59 } }).refusals).toEqual(['the laptop is on battery (59 %) — plug it in'])
    expect(gateVerdict({ ...clear, power: { state: 'unknown', detail: 'PowerShell failed' } }).refusals).toEqual(['it cannot tell whether the laptop is on battery (PowerShell failed)'])
  })

  it('refuses with a position or an order open, listing them as the release does', () => {
    const [refusal] = gateVerdict({ ...clear, terminal: { state: 'present', snapshot: SNAPSHOT } }).refusals
    expect(refusal).toContain('MetaTrader shows 1 open position(s) and 1 pending order(s) on 12345678: POSITION:375371968 EURUSD SHORT')
    expect(refusal).toContain('Run when flat, or pass --owner-go.')
  })

  it('refuses inside 09:00–15:30 on the broker’s clock, and nowhere else: the edges', () => {
    expect(gateVerdict({ ...clear, clock: at(8, 59, 59) }).refusals).toEqual([])
    expect(gateVerdict({ ...clear, clock: at(9, 0) }).refusals).toEqual(["it is 09:00 on the broker's clock — inside his trading hours, 09:00–15:30"])
    expect(gateVerdict({ ...clear, clock: at(15, 29, 59) }).refusals).toEqual(["it is 15:29 on the broker's clock — inside his trading hours, 09:00–15:30"])
    expect(gateVerdict({ ...clear, clock: at(15, 30) }).refusals).toEqual([])
  })

  it('says all three at once', () => {
    expect(gateVerdict({ power: { state: 'battery', percent: null }, terminal: { state: 'present', snapshot: SNAPSHOT }, clock: at(10, 12) }).refusals).toHaveLength(3)
  })

  /** His Q1: nothing of his read is said, never refused — the battery still is. */
  it('with MetaTrader closed or the connector down, refuses nothing it could not read — and says what it could not check', () => {
    const closed = gateVerdict({ ...clear, terminal: { state: 'absent', reason: 'terminal' }, clock: { state: 'unread', why: 'MetaTrader is not open or not logged in' } })
    expect(closed).toEqual({
      refusals: [],
      unchecked: [
        'positions and orders: MetaTrader is not open or not logged in, so nothing of his is being read',
        "the broker's clock: not measured — MetaTrader is not open or not logged in",
      ],
    })
    expect(gateVerdict({ ...clear, terminal: { state: 'absent', reason: 'connector' } }).unchecked).toEqual(['positions and orders: the connector does not answer, so nothing of his is being read'])
    expect(gateVerdict({ ...clear, clock: { state: 'closed' } }).unchecked).toEqual(["the broker's clock: XAUUSD's quote did not move in 10 s — a closed market, no hour guarded"])
  })

  it('refuses an answer it cannot read while the connector is up, and a clock its checks refuse', () => {
    expect(gateVerdict({ ...clear, terminal: { state: 'unreadable', detail: 'not JSON' } }).refusals).toHaveLength(1)
    expect(gateVerdict({ ...clear, clock: { state: 'unmeasurable', detail: 'not a quarter-hour' } }).refusals).toEqual(["it cannot tell the broker's time (not a quarter-hour)"])
  })

  it('on --owner-go, runs anyway: each refusal said as overridden, and kept for the record', () => {
    const verdict = gateVerdict({ ...clear, power: { state: 'battery', percent: 40 }, terminal: { state: 'absent', reason: 'connector' } })
    expect(gateCheckOf(verdict, true)).toEqual({
      refused: false,
      lines: ['  OVERRIDDEN by --owner-go: the laptop is on battery (40 %) — plug it in', '  not checked: positions and orders: the connector does not answer, so nothing of his is being read'],
      owner_go: ['the laptop is on battery (40 %) — plug it in'],
      unchecked: ['positions and orders: the connector does not answer, so nothing of his is being read'],
    })
    expect(gateCheckOf(verdict, false).refused).toBe(true)
  })
})

describe('the power, as PowerShell prints it', () => {
  it.each([
    ['1 59', { state: 'battery', percent: 59 }], ['4 9', { state: 'battery', percent: 9 }], ['2 100', { state: 'ac' }],
    ['6 80', { state: 'ac' }], ['', { state: 'ac' }], ['\r\n', { state: 'ac' }], ['x 1', { state: 'unknown', detail: 'BatteryStatus read as "x"' }],
  ])('"%s"', (output, power) => {
    expect(powerOf(output)).toEqual(power)
  })
})

describe('the broker’s clock, measured from a quote', () => {
  const quoteAt = (quote_time: number): QuoteReading => ({
    state: 'present', quote: { symbol: 'XAUUSD', price_scale: 100, bid_scaled: 400_000, ask_scaled: 400_020, quote_time, account_login: 53_270_668, server: 'Alpari-MT5-Demo' },
  })
  /** A host clock that moves only when it is waited on, and a quote that is `staleness` s old at every read. */
  const fake = (quoteTimes: readonly (QuoteReading | number)[]) => {
    let hostMs = 1_794_802_000_000 // 14:06:40 UTC
    let call = 0
    const quotes: QuoteSource = { readQuote: () => {
      const next = quoteTimes[Math.min(call, quoteTimes.length - 1)] ?? 0
      call += 1
      return Promise.resolve(typeof next === 'number' ? quoteAt(next) : next)
    } }
    return { quotes, now: () => hostMs, wait: (ms: number) => { hostMs += ms; return Promise.resolve() }, calls: () => call }
  }
  const BROKER_NOW = 1_794_802_000 + 2 * 3_600 // UTC+2: 16:06:40 broker

  it('measures the offset from a quote that moved, and says the broker’s time', async () => {
    const clock = fake([BROKER_NOW, BROKER_NOW + 1])
    expect(await readBrokerTime(clock.quotes, clock.now, clock.wait)).toEqual({ state: 'measured', broker_unix: BROKER_NOW + 1 })
  })

  it('reads again through a quiet moment before calling the market closed (his Q1)', async () => {
    const clock = fake([BROKER_NOW, BROKER_NOW, BROKER_NOW, BROKER_NOW + 4])
    expect(await readBrokerTime(clock.quotes, clock.now, clock.wait)).toMatchObject({ state: 'measured' })
    expect(clock.calls()).toBe(4)
  })

  it('calls a quote that does not move in ~10 s a closed market', async () => {
    const clock = fake([BROKER_NOW - 90_000])
    expect(await readBrokerTime(clock.quotes, clock.now, clock.wait)).toEqual({ state: 'closed' })
  })

  it('says it did not measure when the connector or MetaTrader does not answer', async () => {
    const down = fake([{ state: 'absent', reason: 'connector' }])
    expect(await readBrokerTime(down.quotes, down.now, down.wait)).toEqual({ state: 'unread', why: 'the connector does not answer' })
    const closed = fake([{ state: 'absent', reason: 'terminal' }])
    expect(await readBrokerTime(closed.quotes, closed.now, closed.wait)).toEqual({ state: 'unread', why: 'MetaTrader is not open or not logged in' })
  })
})

describe('the flag and the record', () => {
  it('takes --owner-go beside --resume, and gives Playwright everything else', () => {
    expect(resumeFrom(['--owner-go', '--resume'])).toBe(true)
    expect(() => resumeFrom(['--owner'])).toThrow(/--resume and --owner-go/)
    expect(ownerGoFrom(['--owner-go', 'e2e/x.spec.ts'])).toEqual({ ownerGo: true, rest: ['e2e/x.spec.ts'] })
  })

  it('keeps what was overridden and what went unchecked in the run’s record, and reads older lines without them', () => {
    const base = { at: '2026-11-17T03:30:00+03:30', tree: 'abc', resume: false, ready: true, total_s: 1, start_time: null, stages: [] }
    const [said, older] = recordsIn(`${JSON.stringify({ ...base, owner_go: ['the laptop is on battery (40 %) — plug it in'], unchecked: ['x'] })}\n${JSON.stringify(base)}\n`)
    expect(said).toMatchObject({ owner_go: ['the laptop is on battery (40 %) — plug it in'], unchecked: ['x'] })
    expect(older).not.toHaveProperty('owner_go')
  })
})
