import { describe, expect, it } from 'vitest'

import { brokerDayOfUnix, brokerMidnight } from '../../../shared/broker-day.ts'
import { atrM5, buildMorningPack, closedBars, D1_BARS, H1_BARS, HOUR_SECONDS, M5_SECONDS, meanDayRange, morningPackText, testedLevel, type M1Bar } from './morning-pack.ts'

/**
 * **R4 (research/RESEARCH_RULES.md): a bar labelled `T` on timeframe `N` is used only from `T + N`.** Red-proofs, each
 * against this file alone: `start + size > nowBroker` made `start > nowBroker` (the forming bar let in) turned all
 * four R4 cases red, and three of the pack's.
 */
const at = (day: string, hour: number, minute = 0): number => brokerMidnight(day) + hour * 3600 + minute * 60

/** One M1 bar per minute of `[from, to)`, each high/low given by `price(time)` — highs and lows only, as D-474 reads them. */
function minutes(from: number, to: number, price: (time: number) => readonly [number, number]): M1Bar[] {
  const bars: M1Bar[] = []
  for (let time = from; time < to; time += 60) {
    const [high, low] = price(time)
    bars.push({ time, high_scaled: high, low_scaled: low })
  }
  return bars
}

/** Every minute of a broker day 01:00–23:00, its range drifting by the hour so each H1 and D1 is distinct. */
function tradingDay(day: string, base: number): M1Bar[] {
  return minutes(at(day, 1), at(day, 23), (time) => {
    const hour = Math.floor((time - brokerMidnight(day)) / 3600)
    return [base + hour * 10 + 5, base + hour * 10 - 5]
  })
}

const WEEKDAYS = ['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-26', '2026-10-27']
const history = WEEKDAYS.flatMap((day, index) => tradingDay(day, 400_000 + index * 1_000))
const today = minutes(at('2026-10-28', 1), at('2026-10-28', 8, 30), (time) => [410_000 + Math.floor((time - at('2026-10-28', 0)) / 3600), 409_900])
const M1 = [...history, ...today]
const NOW = at('2026-10-28', 8, 30)
const pack = (now: number = NOW, m1: readonly M1Bar[] = M1) => buildMorningPack({ symbol: 'XAUUSD', priceScale: 100, m1, nowBroker: now })

describe('closed bars only (R4)', () => {
  it('leaves out the hour forming now: at 08:30 the last H1 is 07:00', () => {
    expect(pack().h1.at(-1)?.start).toBe(at('2026-10-28', 7))
    expect(closedBars(M1, HOUR_SECONDS, at('2026-10-28', 8)).at(-1)?.start).toBe(at('2026-10-28', 7))
  })

  it('never holds today as a D1, and yesterday only once its last second is past', () => {
    expect(pack().d1.at(-1)?.start).toBe(brokerMidnight('2026-10-27'))
    expect(closedBars(M1, 86_400, brokerMidnight('2026-10-28') - 1).at(-1)?.start).toBe(brokerMidnight('2026-10-26'))
    expect(closedBars(M1, 86_400, brokerMidnight('2026-10-28')).at(-1)?.start).toBe(brokerMidnight('2026-10-27'))
  })

  it('red-proof: shifting now back by one H1 bar changes the pack', () => {
    const earlier = pack(NOW - HOUR_SECONDS)
    expect(earlier.h1.at(-1)?.start).toBe(at('2026-10-28', 6))
    expect(morningPackText(earlier)).not.toBe(morningPackText(pack()))
    expect(earlier.candidates.find((zone) => zone.source === 'SESSION_HIGH')?.level).not.toBe(pack().candidates.find((zone) => zone.source === 'SESSION_HIGH')?.level)
  })

  it('a minute after now is not read into anything', () => {
    const later = [...M1, ...minutes(NOW, NOW + 600, () => [999_999, 1])]
    expect(pack(NOW, later)).toEqual(pack())
  })
})

describe('the pack', () => {
  it('skips the weekend and keeps at most 30 D1 and 48 H1 bars', () => {
    const days = pack().d1.map((bar) => bar.start)
    expect(days).toEqual(WEEKDAYS.map(brokerMidnight))
    expect(pack().h1.length).toBe(H1_BARS)
    const long = Array.from({ length: 40 }, (_, index) => tradingDay(brokerDayOfUnix(brokerMidnight('2026-09-01') + index * 86_400), 400_000)).flat()
    expect(buildMorningPack({ symbol: 'XAUUSD', priceScale: 100, m1: long, nowBroker: brokerMidnight('2026-10-28') }).d1.length).toBe(D1_BARS)
  })

  it('names yesterday’s high and low with the hour that made them, and today’s closed hours as the session', () => {
    const zones = new Map(pack().candidates.map((zone) => [zone.source, zone]))
    expect(zones.get('PREV_DAY_HIGH')).toEqual({ source: 'PREV_DAY_HIGH', n: null, level: 406_225, low: 406_215, high: 406_225 })
    expect(zones.get('PREV_DAY_LOW')).toEqual({ source: 'PREV_DAY_LOW', n: null, level: 406_005, low: 406_005, high: 406_015 })
    expect(zones.get('SESSION_HIGH')?.level).toBe(410_007)
    expect(zones.get('SESSION_LOW')?.level).toBe(409_900)
  })

  it('holds every printed price in `prices`, and nothing between bars', () => {
    const built = pack()
    for (const bar of [...built.d1, ...built.h1]) expect(built.prices.has(bar.high) && built.prices.has(bar.low)).toBe(true)
    for (const zone of built.candidates) expect([zone.level, zone.low, zone.high].every((price) => built.prices.has(price))).toBe(true)
    expect(built.prices.has(406_100)).toBe(false)
  })

  it('prints prices at the instrument’s scale and says only closed bars are listed', () => {
    const text = morningPackText(pack())
    expect(text).toContain('2026-10-27 H 4062.25 L 4060.05')
    expect(text).toContain('Only CLOSED bars')
    expect(text).toContain('PREV_DAY_HIGH · 4062.25 · 4062.15–4062.25')
  })
})

describe('a tested level (R3: the tolerance is a share of the mean D1 range)', () => {
  const hours = [400_000, 400_300, 400_004, 400_900, 400_002].map((high, index) => ({ start: index * 3600, high, low: high - 100 }))

  it('is the level touched most, at least twice, its band the touches', () => {
    expect(testedLevel(hours, 'high', 5)).toEqual({ n: 3, level: 400_002, low: 400_000, high: 400_004 })
    expect(testedLevel(hours, 'high', 1)).toBeNull()
  })

  it('scales with the range: the same highs, a wider range takes more touches in', () => {
    const narrow = [{ start: 0, high: 400_050, low: 400_000 }]
    const wide = [{ start: 0, high: 405_000, low: 400_000 }]
    expect(meanDayRange(narrow)).toBe(50)
    expect(meanDayRange(wide)).toBe(5_000)
    expect(testedLevel(hours, 'high', Math.floor((meanDayRange(narrow) ?? 0) / 10))).toMatchObject({ n: 3 })
    expect(testedLevel(hours, 'high', Math.floor((meanDayRange(wide) ?? 0) / 10))).toMatchObject({ n: 4 })
  })
})

/**
 * **ATR(14, M5), closed bars only** (PLAN-3, D-836): the mean high − low of the last 14 closed M5 bars. Red-proof,
 * against this file alone: `closedBars` given `nowBroker + M5_SECONDS` (the forming bar let in) turned the shift case
 * and the fewer-than-14 case red.
 */
describe('atrM5', () => {
  /** Each M5 bar of the morning a range of its own: 1.00 + 0.10 × its index from 07:00, so the last 14 are known. */
  const ranges = minutes(at('2026-10-28', 7), at('2026-10-28', 8, 30), (time) => {
    const index = Math.floor((time - at('2026-10-28', 7)) / M5_SECONDS)
    return [420_000 + 100 + index * 10, 420_000]
  })

  it('is the mean range of the last 14 closed M5 bars, floored', () => {
    // At 08:30, bars 04…17 are the last 14 closed (07:20 … 08:25): ranges 1.40 … 2.70, mean 2.05.
    expect(atrM5(ranges, at('2026-10-28', 8, 30))).toBe(205)
  })

  it('red-proof (R4): shifting now back by one M5 bar changes it — the forming bar is never read', () => {
    expect(atrM5(ranges, at('2026-10-28', 8, 25))).toBe(195)
    expect(atrM5(ranges, at('2026-10-28', 8, 29))).toBe(195)
  })

  it('is null with fewer than 14 closed bars, and for a flat run that measures nothing', () => {
    expect(atrM5(ranges, at('2026-10-28', 8, 5))).toBe(null) // 13 closed: 07:00 … 08:00
    expect(atrM5(minutes(at('2026-10-28', 7), at('2026-10-28', 9), () => [420_000, 420_000]), at('2026-10-28', 9))).toBe(null)
  })
})
