import { describe, expect, it } from 'vitest'

import {
  cancelConditions, cancelTimeOf, MIN_CANCEL_SECONDS, priceConditionOf, watchesPrice, type CancelTimeChoice, type PriceFacts,
} from './cancel-conditions.ts'
import type { LifeFacts } from './life-warnings.ts'
import type { Heartbeat } from './protocol.ts'

/**
 * **His conditions at the send** (UX-10C, D-1016): a time always — today's rule by default, his up to the broker day's
 * end since UX-11A2 item 6 (D-1034), never wrapped to tomorrow — and a Bid level, judged against the Bid now and the side
 * the order fills from. Gold at scale 100 throughout. Red-proofed (item 6) by putting the 60-minute cap back.
 */
const at = (clock: string): number => Date.UTC(2026, 10, 17, ...(clock.split(':').map(Number) as [number, number, number])) / 1000
const NOW = at('12:00:30')
const time = (choice: CancelTimeChoice, now: number | null = NOW) => cancelTimeOf(now, choice)
const beat = (version: string, mode: Heartbeat['mode'] = 'LIVE'): Heartbeat => ({ login: 96_440, mode, enabled: true, trade_allowed: true, magic: 26_102_201, version })
const BID = 410_000 // 4100.00
const ASK = 410_030 // 4100.30 — a spread of 0.30
const facts = (over: Partial<PriceFacts>): PriceFacts => ({
  level_scaled: 411_000, side: 'BUY', entry_scaled: 409_000, instance: 'WORK',
  heartbeat: { beat: beat('1.02'), age_ms: 2_000 }, quote: { bid_scaled: BID, ask_scaled: ASK, age_seconds: 1 }, ...over,
})

const NO_LIFE: LifeFacts = { news: null, hours: null }

describe('the time — always present, the rule by default, his up to the broker day’s end', () => {
  it('is today’s rule by default: the send + 60 minutes', () => {
    expect(time({ by: 'rule' })).toEqual({ row: { condition: 'time', pass: true, reason: { key: 'time-ok', expires_broker_unix: NOW + 3600, minutes: 60 } }, expiry_unix: NOW + 3600 })
  })

  it('takes minutes from now — past the 60 the rule gives, up to the day’s end and no further (item 6)', () => {
    expect(time({ by: 'minutes', minutes: 30 }).expiry_unix).toBe(NOW + 1800)
    expect(time({ by: 'minutes', minutes: 60 }).expiry_unix).toBe(NOW + 3600)
    expect(time({ by: 'minutes', minutes: 61 }).row.reason).toEqual({ key: 'time-ok', expires_broker_unix: NOW + 61 * 60, minutes: 61 })
    expect(time({ by: 'minutes', minutes: 600 }).expiry_unix).toBe(NOW + 600 * 60)
    // 12:00:30 + 704 min = 23:44:30, inside; 705 = 23:45:30, past the day's end − 15.
    expect(time({ by: 'minutes', minutes: 704 }).row.pass).toBe(true)
    expect(time({ by: 'minutes', minutes: 705 }).row.reason).toEqual({ key: 'time-after-day', day_end_broker_unix: at('23:45:00') })
  })

  it('takes an HH:MM on the broker’s clock — refused at or before now, never moved to tomorrow', () => {
    expect(time({ by: 'until', clock: '12:45' }).row.reason).toEqual({ key: 'time-ok', expires_broker_unix: at('12:45:00'), minutes: 44 })
    expect(time({ by: 'until', clock: '11:30' }).row.reason).toEqual({ key: 'time-before-now', clock: '11:30' })
    expect(time({ by: 'until', clock: '12:00' }, at('12:00:00')).row.reason).toEqual({ key: 'time-before-now', clock: '12:00' })
    expect(time({ by: 'until', clock: '13:05' }).row.reason).toEqual({ key: 'time-ok', expires_broker_unix: at('13:05:00'), minutes: 64 })
    expect(time({ by: 'until', clock: '23:45' }).row.pass).toBe(true)
    expect(time({ by: 'until', clock: '23:46' }).row.reason).toEqual({ key: 'time-after-day', day_end_broker_unix: at('23:45:00') })
  })

  it(`is refused under ${String(MIN_CANCEL_SECONDS / 60)} minutes from now, however it is given`, () => {
    expect(time({ by: 'minutes', minutes: 4 }).row.reason).toEqual({ key: 'time-too-soon', min_minutes: 5 })
    expect(time({ by: 'until', clock: '12:05' }).row.reason).toEqual({ key: 'time-too-soon', min_minutes: 5 })
    expect(time({ by: 'minutes', minutes: 5 }).row.pass).toBe(true)
    // Near the day's end the rule itself is shorter: 4 minutes before it, nothing can be sent.
    expect(time({ by: 'rule' }, at('23:41:00')).row.reason).toEqual({ key: 'time-too-soon', min_minutes: 5 })
    expect(time({ by: 'rule' }, at('23:10:00')).row.reason).toEqual({ key: 'time-ok', expires_broker_unix: at('23:45:00'), minutes: 35 })
  })

  it('one broker instant fixed at his press — a change of conditions’ second half (item 11): judged like any other', () => {
    expect(time({ by: 'at', broker_unix: at('15:00:00') }).row.reason).toEqual({ key: 'time-ok', expires_broker_unix: at('15:00:00'), minutes: 179 })
    expect(time({ by: 'at', broker_unix: at('12:00:00') }).row.reason).toEqual({ key: 'time-before-now', clock: '12:00' })
    expect(time({ by: 'at', broker_unix: at('23:50:00') }).row.reason).toEqual({ key: 'time-after-day', day_end_broker_unix: at('23:45:00') })
  })

  it('a change of conditions keeps its wait on top of the minimum — what its press takes, its second send takes (item 11, M1)', () => {
    expect(cancelTimeOf(NOW, { by: 'minutes', minutes: 5 }, 60).row.reason).toEqual({ key: 'time-too-soon', min_minutes: 6 })
    expect(cancelTimeOf(NOW, { by: 'minutes', minutes: 6 }, 60).row.pass).toBe(true)
  })

  it('is refused in the day’s last quarter hour, and with no measured clock', () => {
    expect(time({ by: 'rule' }, at('23:45:00')).row.reason).toEqual({ key: 'time-near-rollover' })
    expect(time({ by: 'rule' }, null).row.reason).toEqual({ key: 'time-no-clock' })
  })
})

describe('the EA that watches a price — 1.02 or later, as two integers (M3)', () => {
  it.each([['1.02', true], ['1.10', true], ['1.100', true], ['2.00', true], ['1.01', false], ['1.1', false], ['1.00', false], ['0.99', false], ['1.02a', false], ['', false]] as const)(
    '%s → %s', (version, watches) => { expect(watchesPrice(version)).toBe(watches) },
  )
})

describe('the Bid level — its side fixed at the send, refused when the order’s own fill would cross it first', () => {
  it('a buy limit (entry below the market): above the Bid is GE and allowed', () => {
    expect(priceConditionOf(facts({ level_scaled: 411_000 }))).toEqual({
      row: { condition: 'price', pass: true, reason: { key: 'price-ok', when: 'GE', level_scaled: 411_000 } }, cancel: { level_scaled: 411_000, when: 'GE' },
    })
  })

  it('a buy limit: below the Bid is dead down to the fill’s Bid (entry − spread), beyond the entry past it', () => {
    expect(priceConditionOf(facts({ level_scaled: 409_500 })).row.reason).toEqual({ key: 'price-dead', level_scaled: 409_500 })
    expect(priceConditionOf(facts({ level_scaled: 408_970 })).row.reason).toEqual({ key: 'price-dead', level_scaled: 408_970 }) // entry − spread itself
    expect(priceConditionOf(facts({ level_scaled: 408_969 })).row.reason).toEqual({ key: 'price-beyond', level_scaled: 408_969 })
  })

  it('a sell limit (entry above): below the Bid is LE and allowed; above it dead to the entry, beyond after', () => {
    const sell = { side: 'SELL' as const, entry_scaled: 411_000 }
    expect(priceConditionOf(facts({ ...sell, level_scaled: 409_000 })).cancel).toEqual({ level_scaled: 409_000, when: 'LE' })
    expect(priceConditionOf(facts({ ...sell, level_scaled: 410_500 })).row.reason.key).toBe('price-dead')
    expect(priceConditionOf(facts({ ...sell, level_scaled: 411_000 })).row.reason.key).toBe('price-dead')
    expect(priceConditionOf(facts({ ...sell, level_scaled: 411_001 })).row.reason.key).toBe('price-beyond')
  })

  it('a buy stop is cancelled from below, a sell stop from above', () => {
    expect(priceConditionOf(facts({ entry_scaled: 411_000, level_scaled: 409_500 })).cancel).toEqual({ level_scaled: 409_500, when: 'LE' })
    expect(priceConditionOf(facts({ entry_scaled: 411_000, level_scaled: 410_500 })).row.reason.key).toBe('price-dead')
    expect(priceConditionOf(facts({ side: 'SELL', entry_scaled: 409_000, level_scaled: 410_500 })).cancel).toEqual({ level_scaled: 410_500, when: 'GE' })
  })

  it('a change’s second half: the side judged at his press must hold — the Bid crossed his level meanwhile is refused (item 11)', () => {
    expect(priceConditionOf(facts({ level_scaled: 411_000, expect_when: 'GE' })).row.pass).toBe(true)
    expect(priceConditionOf(facts({ level_scaled: 411_000, expect_when: 'LE' })).row.reason).toEqual({ key: 'price-side-moved', level_scaled: 411_000 })
  })

  it('the Bid itself is refused — it would cancel at once', () => {
    expect(priceConditionOf(facts({ level_scaled: BID })).row.reason).toEqual({ key: 'price-at-bid', level_scaled: BID })
  })

  it('refused — never dropped — without an EA that watches it, running, or a fresh Bid (M4)', () => {
    expect(priceConditionOf(facts({ heartbeat: null })).row.reason).toEqual({ key: 'price-ea-off' })
    expect(priceConditionOf(facts({ heartbeat: { beat: beat('1.02'), age_ms: 30_001 } })).row.reason).toEqual({ key: 'price-ea-off' })
    expect(priceConditionOf(facts({ heartbeat: { beat: beat('1.01'), age_ms: 1_000 } })).row.reason).toEqual({ key: 'price-ea-old', version: '1.01' })
    expect(priceConditionOf(facts({ quote: null })).row.reason).toEqual({ key: 'price-no-bid' })
    expect(priceConditionOf(facts({ quote: { bid_scaled: BID, ask_scaled: ASK, age_seconds: 11 } })).row.reason).toEqual({ key: 'price-no-bid' })
    expect(priceConditionOf(facts({ quote: { bid_scaled: BID, ask_scaled: ASK, age_seconds: 10 } })).row.pass).toBe(true)
  })

  it('the simulator is not offered it: refused under the EA’s row, whatever its heartbeat says (scope-warden)', () => {
    expect(priceConditionOf(facts({ instance: 'SIM', heartbeat: { beat: beat('1.02', 'SIM'), age_ms: 1_000 } })).row.reason).toEqual({ key: 'price-ea-old', version: '1.02' })
    expect(priceConditionOf(facts({ instance: 'SIM', heartbeat: null })).row.reason).toEqual({ key: 'price-ea-old', version: null })
  })
})

describe('the verdict of one send', () => {
  it('a time, a price and how the time is kept — sendable only when every row passes', () => {
    const verdict = cancelConditions({ brokerNowUnix: NOW, time: { by: 'rule' }, price: facts({}), expiry_kind: 'SPECIFIED', life: NO_LIFE })
    expect(verdict.rows.map((row) => [row.condition, row.pass])).toEqual([['time', true], ['price', true], ['kind', true]])
    expect(verdict).toMatchObject({ sendable: true, expiry_unix: NOW + 3600, cancel: { level_scaled: 411_000, when: 'GE' }, expiry_kind: 'SPECIFIED' })
    expect(cancelConditions({ brokerNowUnix: NOW, time: { by: 'minutes', minutes: 2 }, price: null, expiry_kind: null, life: NO_LIFE }).sendable).toBe(false)
    expect(cancelConditions({ brokerNowUnix: NOW, time: { by: 'rule' }, price: facts({ level_scaled: BID }), expiry_kind: null, life: NO_LIFE })).toMatchObject({ sendable: false, cancel: null })
  })

  it('says how the time is kept in each of its four ways, never as a ✖', () => {
    for (const expiry of ['SPECIFIED', 'DAY', 'GTC', null] as const) {
      const verdict = cancelConditions({ brokerNowUnix: NOW, time: { by: 'rule' }, price: null, expiry_kind: expiry, life: NO_LIFE })
      expect(verdict.rows.at(-1)).toEqual({ condition: 'kind', pass: true, reason: { key: 'kind', kind: expiry } })
      expect(verdict.sendable).toBe(true)
    }
  })

  it('a price asked of a plan with no side or entry is not sendable, and has no row of its own (S1 says why)', () => {
    const verdict = cancelConditions({ brokerNowUnix: NOW, time: { by: 'rule' }, price: 'unjudged', expiry_kind: null, life: NO_LIFE })
    expect(verdict).toMatchObject({ sendable: false, cancel: null })
    expect(verdict.rows.map((row) => row.condition)).toEqual(['time', 'kind'])
  })

  it('what the life runs into is a warning beside the rows — never a row, never unsendable (item 6)', () => {
    const news = { news: [{ from_broker_unix: at('13:15:00'), to_broker_unix: at('13:45:00'), names: ['Nonfarm Payrolls'] }], hours: null }
    const crossing = cancelConditions({ brokerNowUnix: NOW, time: { by: 'minutes', minutes: 90 }, price: null, expiry_kind: 'SPECIFIED', life: news })
    expect(crossing).toMatchObject({ sendable: true, warnings: [{ key: 'life-news', windows: news.news }] })
    expect(crossing.rows.map((row) => row.condition)).toEqual(['time', 'kind'])
    // Ending before the window opens: nothing to say. A refused time says nothing either — its ✖ is the row.
    expect(cancelConditions({ brokerNowUnix: NOW, time: { by: 'minutes', minutes: 60 }, price: null, expiry_kind: null, life: news }).warnings).toEqual([])
    expect(cancelConditions({ brokerNowUnix: NOW, time: { by: 'minutes', minutes: 705 }, price: null, expiry_kind: null, life: news }).warnings).toEqual([])
  })
})
