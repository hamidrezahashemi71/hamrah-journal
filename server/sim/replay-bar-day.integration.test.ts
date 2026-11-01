import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { brokerClockFrom } from '../../shared/broker-clock.ts'
import { DealsSnapshotSchema } from '../../shared/schemas/deal.ts'
import { ROOT } from '../../shared/source-files.ts'
import { brokerUnix, writeBarDay, type BarDay, type BarRow } from '../test-support/bar-day.ts'
import { startTestReplay, type TestReplay } from '../test-support/replay.ts'
import { BarsSnapshotSchema, OhlcBarsSnapshotSchema } from '../terminal/bars-source.ts'
import { lateItems } from './look-ahead.ts'
import { readRecording } from './recording.ts'

/**
 * **A bar-file day, served by the replay as the real connector serves a live one** (SIM-1, SIM-B1…B4, SIM-C14).
 *
 * The contract test proves the replay's code path on a recording; this proves what a bar file adds: the bars, the
 * quote and the clock samples a historical day is served with — through the same real connector code, checked
 * with the journal's own schemas and its own clock arithmetic.
 */

const FIXTURE = join(ROOT, 'server', 'sim', 'fixtures', '2026-10-23.jsonl')
const get = async (replay: TestReplay, path: string): Promise<{ status: number; body: string; headers: Headers }> => {
  const response = await fetch(`${replay.url}${path}`, { redirect: 'error' })
  return { status: response.status, body: await response.text(), headers: response.headers }
}

describe('closed bars from a bar file are served exactly as the real connector served those bars', () => {
  const exchanges = readRecording(readFileSync(FIXTURE, 'utf8'))
  const recordedBars = exchanges.filter((exchange) => exchange.path === '/bars' && exchange.status === 200)
  // The bars as the recording last knew each one: closed ones are final, and those are what is compared.
  const final = new Map<number, { high: number; low: number }>()
  for (const exchange of recordedBars) {
    for (const bar of BarsSnapshotSchema.parse(JSON.parse(exchange.body)).bars) final.set(bar.time, { high: bar.high_scaled, low: bar.low_scaled })
  }
  const rows: BarRow[] = [...final].map(([time, { high, low }]) => ({ time, open: low, high, low, close: low, spread: 9 }))
  let day: BarDay
  let replay: TestReplay

  beforeAll(async () => {
    day = writeBarDay(rows, '2026-10-23')
    replay = await startTestReplay({ config: day.config })
  })
  afterAll(async () => { await replay.close(); day.remove() })

  it('every recorded /bars answer, at its own clock, cut to the bars closed by then', async () => {
    expect(recordedBars.length).toBeGreaterThan(10)
    for (const exchange of recordedBars) {
      const clock = exchange.clock_unix ?? 0
      await replay.setClock(clock)
      const served = await get(replay, `${exchange.path}${exchange.query}`)
      const closed = (body: string): unknown => {
        const snapshot = BarsSnapshotSchema.parse(JSON.parse(body))
        return { ...snapshot, bars: snapshot.bars.filter((bar) => bar.time + 60 <= clock) }
      }
      expect(served.status).toBe(200)
      expect(closed(served.body), `#${String(exchange.seq)}`).toEqual(closed(exchange.body))
    }
  })
})

describe('a played day (SIM-B2, SIM-B3, SIM-L, SIM-C14)', () => {
  // Wednesday 2026-10-21: three bars from 01:05, a missing minute, then two more. Prices in cents.
  const rows: BarRow[] = [
    { time: brokerUnix('2026-10-21T01:05:00'), open: 402_000, high: 402_150, low: 401_900, close: 402_100, spread: 16 },
    { time: brokerUnix('2026-10-21T01:06:00'), open: 402_100, high: 402_300, low: 402_050, close: 402_250, spread: 17 },
    { time: brokerUnix('2026-10-21T01:07:00'), open: 402_250, high: 402_260, low: 401_800, close: 401_850, spread: 15 },
    { time: brokerUnix('2026-10-21T01:09:00'), open: 401_900, high: 402_000, low: 401_700, close: 401_950, spread: 20 },
    { time: brokerUnix('2026-10-21T01:10:00'), open: 401_950, high: 402_400, low: 401_950, close: 402_350, spread: 18 },
  ]
  const at = (minute: string): number => brokerUnix(`2026-10-21T${minute}:00`)
  let day: BarDay
  let replay: TestReplay

  beforeAll(async () => {
    day = writeBarDay(rows, '2026-10-21', { offsetMinutes: 180 })
    replay = await startTestReplay({ config: day.config })
  })
  afterAll(async () => { await replay.close(); day.remove() })

  it('the bar forming at T is served as its open alone; the ones before it whole (SIM-B2)', async () => {
    await replay.setClock(at('01:07'))
    const bars = BarsSnapshotSchema.parse(JSON.parse((await get(replay, `/bars?symbol=XAUUSD&from=${String(at('01:00'))}&to=${String(at('01:20'))}`)).body))
    expect(bars.bars).toEqual([
      { time: at('01:05'), high_scaled: 402_150, low_scaled: 401_900 },
      { time: at('01:06'), high_scaled: 402_300, low_scaled: 402_050 },
      { time: at('01:07'), high_scaled: 402_250, low_scaled: 402_250 },
    ])
  })

  it('with ohlc=1, each closed bar with its open and close, the forming one its open alone — the condition engine reads replayed bars as live ones (D-860)', async () => {
    await replay.setClock(at('01:07'))
    const bars = OhlcBarsSnapshotSchema.parse(JSON.parse((await get(replay, `/bars?symbol=XAUUSD&from=${String(at('01:00'))}&to=${String(at('01:20'))}&ohlc=1`)).body))
    expect(bars.bars).toEqual([
      { time: at('01:05'), open_scaled: 402_000, high_scaled: 402_150, low_scaled: 401_900, close_scaled: 402_100 },
      { time: at('01:06'), open_scaled: 402_100, high_scaled: 402_300, low_scaled: 402_050, close_scaled: 402_250 },
      { time: at('01:07'), open_scaled: 402_250, high_scaled: 402_250, low_scaled: 402_250, close_scaled: 402_250 },
    ])
  })

  it('the quote at T is the forming bar’s open at its minute; in a gap, the last close at its last second (SIM-B3)', async () => {
    await replay.setClock(at('01:07'))
    expect(JSON.parse((await get(replay, '/quote?name=XAUUSD')).body)).toMatchObject({ bid_scaled: 402_250, ask_scaled: 402_265, quote_time: at('01:07') })
    await replay.setClock(at('01:08'))
    expect(JSON.parse((await get(replay, '/quote?name=XAUUSD')).body)).toMatchObject({ bid_scaled: 401_850, ask_scaled: 401_865, quote_time: at('01:07') + 59 })
  })

  it('the clock carries the same quote, for the transport bar — scaled, with its scale (F5, D-743)', async () => {
    await replay.setClock(at('01:07'))
    expect((await replay.clock()).quote).toEqual({ bid_scaled: 402_250, ask_scaled: 402_265, price_scale: 100 })
    await replay.setClock(at('01:08'))
    expect((await replay.clock()).quote).toEqual({ bid_scaled: 401_850, ask_scaled: 401_865, price_scale: 100 })
  })

  it('serves nothing later than T on any endpoint, even for windows reaching past it (SIM-L1…L9)', async () => {
    const paths = (t: number): string[] => [
      '/snapshot', '/live', '/symbol?name=XAUUSD', '/quote?name=XAUUSD', '/recorder-events?account=10000001',
      `/bars?symbol=XAUUSD&from=${String(t - 3600)}&to=${String(t + 3600)}`, `/bars?symbol=XAUUSD&from=${String(t - 3600)}&to=${String(t + 3600)}&ohlc=1`, `/deals?from=${String(t - 86_400)}&to=${String(t + 2 * 86_400)}`,
      '/terminal-log?account=10000001&date=20261021',
    ]
    for (const minute of ['01:05', '01:06', '01:07', '01:08', '01:09', '01:10', '01:30']) {
      await replay.setClock(at(minute))
      for (const path of paths(at(minute))) {
        const served = await get(replay, path)
        expect(served.status, `${minute} ${path}: ${served.body}`).toBe(200)
        expect(lateItems({ path: path.split('?')[0] ?? path, status: served.status, body: served.body }, at(minute)), `${minute} ${path}`).toEqual([])
      }
    }
  })

  it('/deals carries the played symbol’s clock samples, and the journal measures the configured offset from them (SIM-C14)', async () => {
    await replay.setClock(at('01:09'))
    const deals = DealsSnapshotSchema.parse(JSON.parse((await get(replay, `/deals?from=${String(at('00:00'))}&to=${String(at('23:59'))}`)).body))
    expect(deals.deals).toEqual([])
    expect(brokerClockFrom(deals.clock)).toMatchObject({ state: 'measured', offset_minutes: 180 })
  })

  it('between bars the sampled quote stands still, and the journal refuses it as it refuses a shut market’s (SIM-C14)', async () => {
    await replay.setClock(at('01:08'))
    const deals = DealsSnapshotSchema.parse(JSON.parse((await get(replay, `/deals?from=${String(at('00:00'))}&to=${String(at('23:59'))}`)).body))
    expect(brokerClockFrom(deals.clock)).toMatchObject({ state: 'unmeasurable', reason: 'quote-not-advancing' })
  })

  it('says where the spread came from, in a header, so no body differs from the real connector’s (SIM-B4)', async () => {
    expect((await get(replay, '/live')).headers.get('x-hamrah-sim-spread')).toBe('file')
  })

  it('/terminal-log is absent, and /health names a replay, never the connector (SIM-C11, SIM-C9)', async () => {
    expect(JSON.parse((await get(replay, '/terminal-log?account=10000001&date=20261021')).body)).toEqual({ state: 'absent' })
    const health = JSON.parse((await get(replay, '/health')).body) as { connector_version: string; allow_list: string[] }
    expect(health.connector_version).toMatch(/-sim$/)
    expect(health.allow_list).toHaveLength(11)
  })
})

describe('a bar file without a spread column (SIM-B4)', () => {
  let day: BarDay
  let replay: TestReplay

  beforeAll(async () => {
    const minute = brokerUnix('2026-10-21T01:05:00')
    day = writeBarDay([{ time: minute, open: 402_000, high: 402_100, low: 401_900, close: 402_050 }], '2026-10-21', { spreadFallback: 30 })
    replay = await startTestReplay({ config: day.config })
  })
  afterAll(async () => { await replay.close(); day.remove() })

  it('asks the configured constant above the bid, and says so on every answer', async () => {
    const served = await get(replay, '/quote?name=XAUUSD')
    expect(JSON.parse(served.body)).toMatchObject({ bid_scaled: 402_000, ask_scaled: 402_030 })
    expect(served.headers.get('x-hamrah-sim-spread')).toBe('constant=30')
  })
})

describe('an export with a third decimal on a 2-digit symbol — his FeneFX gold file (owner’s first run F1, D-740)', () => {
  let day: BarDay
  let replay: TestReplay
  const minute = brokerUnix('2026-10-21T01:05:00')

  beforeAll(async () => {
    day = writeBarDay([{ time: minute, open: 465_900, high: 465_950, low: 465_850, close: 465_900, spread: 16 }], '2026-10-21')
    // The cells as his export writes them: `4659.005` was line 95,742's, the one that refused the whole file.
    const bars = join(day.folder, 'XAUUSD_M1.csv')
    const cells = ['4659.000', '4659.500', '4658.500', '4659.000'].join('\t')
    writeFileSync(bars, readFileSync(bars, 'ascii').replace(cells, ['4659.005', '4659.504', '4658.495', '4659.009'].join('\t')), 'ascii')
    replay = await startTestReplay({ config: day.config })
  })
  afterAll(async () => { await replay.close(); day.remove() })

  it('serves every price rounded to the symbol’s digits, half away from zero, as MetaTrader serves its bars', async () => {
    await replay.setClock(minute)
    expect(JSON.parse((await get(replay, '/quote?name=XAUUSD')).body)).toMatchObject({ bid_scaled: 465_901, ask_scaled: 465_917 })
    await replay.setClock(minute + 60)
    const bars = BarsSnapshotSchema.parse(JSON.parse((await get(replay, `/bars?symbol=XAUUSD&from=${String(minute - 60)}&to=${String(minute + 60)}`)).body))
    expect(bars.bars).toEqual([{ time: minute, high_scaled: 465_950, low_scaled: 465_850 }])
    expect(JSON.parse((await get(replay, '/quote?name=XAUUSD')).body)).toMatchObject({ bid_scaled: 465_901 })
  })
})
