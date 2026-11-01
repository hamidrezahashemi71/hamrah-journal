import { describe, expect, it } from 'vitest'

import { brokerStampIso } from '../../broker-clock.ts'
import { M1_SECONDS } from '../../sp2l/bars.ts'
import { readContexts, readOctoberBars, readReferenceHits } from '../../sp2l/fixtures/read-fixtures.ts'
import { dayHits, knownAt } from './hits.ts'

/**
 * **The mechanical player's hits are SIG-A's, on the side its 09:30 proposal allows** (SIM-4, the owner's ruling R2) —
 * held against his reference files (D-854): his 201 hits, and his 13 days' labels at 09:30. And the look-ahead guard on
 * this side: a bar after the moment changes nothing (the brief's red-proof).
 */
const bars = readOctoberBars()
const stamp = (time: number): string => brokerStampIso(time).replace('T', ' ')
const dayStartOf = (day: string): number => Date.parse(`${day}T00:00:00Z`) / 1000
const ofDay = (dayStart: number) => bars.filter((bar) => bar.time >= dayStart && bar.time < dayStart + 86_400)

describe('SIG-A\'s hits, by the 09:30 proposal (R2)', () => {
  it('takes every reference hit of a RANGE day, only the SHORTs of 10-07 (DOWN), only the LONGs of 10-09 (UP)', () => {
    const reference = readReferenceHits()
    const contexts = readContexts()
    expect(contexts).toHaveLength(13)
    for (const { day, ctx } of contexts) {
      const dayStart = dayStartOf(day)
      const { label, hits } = dayHits(ofDay(dayStart), dayStart, dayStart + 86_400)
      expect(label).toBe(ctx === 'TR' ? 'RANGE' : ctx)
      const allowed = ctx === 'UP' ? 'LONG' : ctx === 'DOWN' ? 'SHORT' : null
      const expected = reference.filter((row) => row.signal_t.startsWith(day) && (allowed === null || row.side === allowed))
      expect(hits.map((hit) => `${stamp(hit.signal_time)} ${hit.side}`)).toEqual(expected.map((row) => `${row.signal_t} ${row.side}`))
    }
  })

  it('knows a hit from the minute after its key bar closed — once MetaTrader printed that minute', () => {
    const dayStart = dayStartOf('2026-10-05')
    const signal = Date.parse('2026-10-05T10:51:00Z') / 1000 // his first hit: LONG, key bar 10:52
    const through = (now: number) => dayHits(ofDay(dayStart).filter((bar) => bar.time <= now), dayStart, now).hits.map((hit) => hit.signal_time)
    expect(through(signal + 2 * M1_SECONDS)).toContain(signal) // 10:53 printed: 10:52 is followed, so final
    expect(through(signal + M1_SECONDS)).not.toContain(signal)
    const first = dayHits(ofDay(dayStart), dayStart, dayStart + 86_400).hits[0]
    expect(first === undefined ? null : knownAt(first)).toBe(signal + 2 * M1_SECONDS)
  })
})

describe('the look-ahead guard (SIM-4\'s brief): a bar after the moment changes nothing', () => {
  it.each(['2026-10-05', '2026-10-07', '2026-10-09', '2026-10-21'])('%s, at every minute of its session', (day) => {
    const dayStart = dayStartOf(day)
    const whole = ofDay(dayStart)
    for (let now = dayStart + 10 * 3600; now <= dayStart + 15 * 3600 + 15 * 60; now += M1_SECONDS) {
      const seen = whole.filter((bar) => bar.time <= now)
      const oneMore = whole.filter((bar) => bar.time <= now + M1_SECONDS)
      expect(dayHits(oneMore, dayStart, now)).toEqual(dayHits(seen, dayStart, now))
    }
    const now = dayStart + 12 * 3600
    expect(dayHits(whole, dayStart, now)).toEqual(dayHits(whole.filter((bar) => bar.time <= now), dayStart, now)) // the whole day visible
  })
})
