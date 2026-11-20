import { describe, expect, it } from 'vitest'

import type { PlanCondition } from '../schemas/plan-condition.ts'
import type { OhlcBar } from '../sp2l/bars.ts'
import { readOctoberBars } from '../sp2l/fixtures/read-fixtures.ts'
import { triggersOf, type MarketNow, type PlanToWatch } from './evaluate.ts'

/**
 * **Each rule on hand-built bars** (SIG-A engine, D-860) — the edges the fixture's real day does not sit on: a bar
 * exactly at the level, the bar still forming, the plan written in the middle of a bucket, the quote's side, the fill
 * minute of leg 2, the exit to the second. The whole day against the oracle is `fixture.test.ts`.
 *
 * Red-proofs, each run against this file alone: `<=` for strictly below; the clock instead of a later bar deciding a
 * bucket is over; `>=` for "closes after the plan was written"; `>` for an M1 bar opening at the save; the ask for a LONG's 1R; `>` for the fill minute; the
 * exit a second early — each turned a case below red.
 */
const T0 = Date.UTC(2026, 9, 9, 11, 0) / 1000
const bar = (minute: number, close: number, low = close, high = close): OhlcBar => ({ time: T0 + minute * 60, open: close, high, low, close })
/** Bars at minutes `from … to`, each opening and closing at `price` unless `last` gives the last one's close. */
const run = (from: number, to: number, price: number, last?: number): OhlcBar[] =>
  Array.from({ length: to - from + 1 }, (_, index) => bar(from + index, index === to - from && last !== undefined ? last : price))

const LONG: PlanToWatch = { side: 'LONG', invalidation: { rule: 'M5_CLOSE_BEYOND', levelScaled: 1000, since: T0 - 60 }, structural: null, oneRScaled: null, leg2: false, exitAt: null, writtenAt: T0 - 60 }
/** The plan with its invalidation set at `since` — its own moment since PLAN-CANCEL-1A (D-1044). */
const setAt = (plan: PlanToWatch, since: number): PlanToWatch => ({ ...plan, invalidation: plan.invalidation === null ? null : { ...plan.invalidation, since } })
const market = (over: Partial<MarketNow> = {}): MarketNow => ({ bars: null, position: null, quote: null, brokerNow: T0 + 3600, ...over })
const fire = (plan: PlanToWatch, over: Partial<MarketNow>, fired: readonly PlanCondition[] = []) => triggersOf(plan, market(over), new Set(fired))

describe('invalidation — an M5 close beyond the level', () => {
  // The 11:00 bucket closes at 999 on its 11:04 bar.
  const bucket = run(0, 4, 1005, 999)

  it('fires at the bucket\'s close, once a later bar follows it — the bar, the close and the level kept', () => {
    expect(fire(LONG, { bars: [...bucket, bar(5, 1001)] })).toEqual([
      { condition: 'INVALIDATION', invalidation_kind: 'M5_CLOSE_BEYOND', fired_time: T0 + 300, bar_time: T0, level_scaled: 1000, price_scaled: 999, cancel_when: null },
    ])
  })

  it('never while the bucket\'s last bar is the one read last — it may still be forming, whatever the clock says (R4)', () => {
    expect(fire(LONG, { bars: bucket, brokerNow: T0 + 3600 })).toEqual([])
  })

  it('strictly beyond: a close at the level is not below it', () => {
    expect(fire(LONG, { bars: [...run(0, 4, 1005, 1000), bar(5, 1001)] })).toEqual([])
  })

  it('on the losing side of a SHORT: above', () => {
    const short: PlanToWatch = { ...LONG, side: 'SHORT' }
    expect(fire(short, { bars: [...run(0, 4, 995, 1001), bar(5, 999)] }).map((trigger) => trigger.price_scaled)).toEqual([1001])
    expect(fire(short, { bars: [...run(0, 4, 1005, 999), bar(5, 999)] })).toEqual([])
  })

  it('only a bucket that closes after the level was set: one closing at the very second does not count', () => {
    const bars = [...bucket, bar(5, 1001)]
    expect(fire(setAt(LONG, T0 + 300), { bars })).toEqual([])
    expect(fire(setAt(LONG, T0 + 299), { bars })).toHaveLength(1)
  })
})

describe('invalidation — any trade beyond the level', () => {
  const trades: PlanToWatch = { ...LONG, invalidation: { rule: 'TRADES_BEYOND', levelScaled: 1000, since: T0 - 60 } }

  it('fires at the M1 bar\'s close, on its low for a LONG — once a later bar follows', () => {
    const bars = [bar(0, 1003), bar(1, 1004, 999, 1006), bar(2, 1003)]
    expect(fire(trades, { bars })).toEqual([
      { condition: 'INVALIDATION', invalidation_kind: 'TRADES_BEYOND', fired_time: T0 + 120, bar_time: T0 + 60, level_scaled: 1000, price_scaled: 999, cancel_when: null },
    ])
    expect(fire(trades, { bars: bars.slice(0, 2) })).toEqual([])
  })

  it('only from a bar opening at or after the save: a low inside the save minute may have printed before the plan', () => {
    const bars = [bar(0, 1003), bar(1, 1004, 999, 1006), bar(2, 1003, 998, 1004), bar(3, 1003)]
    expect(fire(setAt(trades, T0 + 70), { bars }).map((trigger) => trigger.bar_time)).toEqual([T0 + 120])
    expect(fire(setAt(trades, T0 + 60), { bars }).map((trigger) => trigger.bar_time)).toEqual([T0 + 60])
  })

  it('on its high for a SHORT, and a high at the level is not beyond it', () => {
    const short: PlanToWatch = { ...trades, side: 'SHORT' }
    expect(fire(short, { bars: [bar(0, 997, 995, 1001), bar(1, 997)] }).map((trigger) => trigger.price_scaled)).toEqual([1001])
    expect(fire(short, { bars: [bar(0, 997, 995, 1000), bar(1, 997)] })).toEqual([])
  })
})

describe('1R — the quote, while the position is open', () => {
  const plan: PlanToWatch = { ...LONG, invalidation: null, oneRScaled: 1100 }
  const position = { openedAt: T0 }

  it('a LONG on the bid at or above 1R, at the quote\'s own minute', () => {
    expect(fire(plan, { position, quote: { bid: 1100, ask: 1102, time: T0 + 125 } })).toEqual([
      { condition: 'ONE_R', invalidation_kind: null, fired_time: T0 + 120, bar_time: null, level_scaled: 1100, price_scaled: 1100, cancel_when: null },
    ])
  })

  it('not on the ask: the price a LONG closes at is the bid', () => {
    expect(fire(plan, { position, quote: { bid: 1099, ask: 1101, time: T0 } })).toEqual([])
  })

  it('a SHORT on the ask at or below it', () => {
    const short: PlanToWatch = { ...plan, side: 'SHORT', oneRScaled: 900 }
    expect(fire(short, { position, quote: { bid: 898, ask: 900, time: T0 } }).map((trigger) => trigger.price_scaled)).toEqual([900])
    expect(fire(short, { position, quote: { bid: 899, ask: 901, time: T0 } })).toEqual([])
  })

  it('never without an open position — a pending plan has nothing at 1R', () => {
    expect(fire(plan, { quote: { bid: 1200, ask: 1202, time: T0 } })).toEqual([])
  })
})

describe('leg 2 — the one detector on settled M5 bars, after the fill', () => {
  // 2026-10-06, whose M5 bars give LONG signals at 12:15 (key 12:20) and next at 13:30 (key 13:35).
  const DAY = Date.UTC(2026, 9, 6) / 1000
  const bars = readOctoberBars().filter((one) => one.time >= DAY && one.time < DAY + 86_400)
  const plan: PlanToWatch = { side: 'LONG', invalidation: null, structural: null, oneRScaled: null, leg2: true, exitAt: null, writtenAt: DAY + 11 * 3600 }
  const at = (hour: number, minute: number, second = 0): number => DAY + hour * 3600 + minute * 60 + second

  it('a signal bar opening at the fill counts; its close of the key bar is the minute', () => {
    expect(fire(plan, { bars, position: { openedAt: at(12, 15) } })).toEqual([
      { condition: 'LEG2', invalidation_kind: null, fired_time: at(12, 25), bar_time: at(12, 15), level_scaled: null, price_scaled: 4_155_155, cancel_when: null },
    ])
  })

  it('one opening before the fill does not: the next signal is the fresh one', () => {
    expect(fire(plan, { bars, position: { openedAt: at(12, 15, 1) } }).map((trigger) => trigger.bar_time)).toEqual([at(13, 30)])
  })

  it('only in the plan\'s direction, and never without an open position', () => {
    expect(fire({ ...plan, side: 'SHORT' }, { bars, position: { openedAt: at(12, 0) } })).toEqual([])
    expect(fire(plan, { bars })).toEqual([])
  })
})

describe('exit by time — his clock\'s minute', () => {
  const plan: PlanToWatch = { ...LONG, invalidation: null, exitAt: T0 + 600 }

  it('fires at that minute, not a second before', () => {
    expect(fire(plan, { brokerNow: T0 + 599 })).toEqual([])
    expect(fire(plan, { brokerNow: T0 + 600 })).toEqual([
      { condition: 'EXIT_BY_TIME', invalidation_kind: null, fired_time: T0 + 600, bar_time: null, level_scaled: null, price_scaled: null, cancel_when: null },
    ])
  })

  it('never on a plan written after its own exit time', () => {
    expect(fire({ ...plan, writtenAt: T0 + 600 }, { brokerNow: T0 + 3600 })).toEqual([])
  })
})

describe('what is not looked for', () => {
  it('a rule already kept, and anything that needs the bars when none were read', () => {
    const bars = [...run(0, 4, 1005, 999), bar(5, 1001)]
    expect(fire(LONG, { bars }, ['INVALIDATION'])).toEqual([])
    expect(fire(LONG, { bars: null })).toEqual([])
  })
})
