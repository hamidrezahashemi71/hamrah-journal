import { describe, expect, it } from 'vitest'

import type { PriceAlert } from '../schemas/price-alert.ts'
import { approachFrom, hasExpired, judgePriceAlert, priceAlert, refusalAtSetting } from './judge.ts'

/** XAUUSD at two decimals (scale 100): 3358.40 is 335_840. */
const GOLD = 335_840
/** USDJPY at three decimals (scale 1000): 151.250 is 151_250. */
const YEN = 151_250
const q = (bid: number, ask: number) => ({ bid_scaled: bid, ask_scaled: ask })

const alert = (over: Partial<PriceAlert> = {}): PriceAlert => ({
  id: '00000000-0000-4000-8000-000000000001', account_id: '00000000-0000-4000-8000-000000000002', symbol: 'XAUUSD', price_scaled: GOLD, price_scale: 100,
  direction: 'up', approach: 'from_below', note: '', card_id: null, multi_day: 0, state: 'armed', armed_count: 1, armed_broker_day: '2026-10-14',
  fired_at: null, fired_quote_scaled: null, created_at: '2026-10-14T10:00:00+03:30', ...over,
})

describe('R24 — touched from below (5L-D part B)', () => {
  it('waits while the Ask is under the level, and fires on the Ask crossing it', () => {
    expect(judgePriceAlert(alert(), q(GOLD - 40, GOLD - 10))).toEqual({ outcome: 'wait', approach: 'from_below' })
    expect(judgePriceAlert(alert(), q(GOLD - 10, GOLD + 20))).toEqual({ outcome: 'fire', approach: 'from_below', side: 'ask', quote_scaled: GOLD + 20 })
  })

  it('fires on an exact touch of the Ask — and never on the Bid alone', () => {
    expect(judgePriceAlert(alert(), q(GOLD - 30, GOLD))).toMatchObject({ outcome: 'fire', side: 'ask', quote_scaled: GOLD })
    expect(judgePriceAlert(alert(), q(GOLD - 1, GOLD - 1))).toMatchObject({ outcome: 'wait' })
  })
})

describe('R24 — touched from above', () => {
  const down = alert({ direction: 'down', approach: 'from_above' })

  it('waits while the Bid is over the level, and fires on the Bid crossing it', () => {
    expect(judgePriceAlert(down, q(GOLD + 10, GOLD + 40))).toEqual({ outcome: 'wait', approach: 'from_above' })
    expect(judgePriceAlert(down, q(GOLD - 20, GOLD + 10))).toEqual({ outcome: 'fire', approach: 'from_above', side: 'bid', quote_scaled: GOLD - 20 })
  })

  it('fires on an exact touch of the Bid — and never on the Ask alone', () => {
    expect(judgePriceAlert(down, q(GOLD, GOLD + 30))).toMatchObject({ outcome: 'fire', side: 'bid', quote_scaled: GOLD })
    expect(judgePriceAlert(down, q(GOLD + 1, GOLD + 1))).toMatchObject({ outcome: 'wait' })
  })
})

describe('R24 — either side', () => {
  const either = alert({ direction: 'either', approach: null })

  it('learns its side from the first price below the level, then fires from below', () => {
    expect(judgePriceAlert(either, q(GOLD - 50, GOLD - 20))).toEqual({ outcome: 'wait', approach: 'from_below' })
    expect(judgePriceAlert({ ...either, approach: 'from_below' }, q(GOLD - 5, GOLD + 5))).toMatchObject({ outcome: 'fire', side: 'ask' })
  })

  it('learns its side from the first price above the level, then fires from above', () => {
    expect(judgePriceAlert(either, q(GOLD + 20, GOLD + 50))).toEqual({ outcome: 'wait', approach: 'from_above' })
    expect(judgePriceAlert({ ...either, approach: 'from_above' }, q(GOLD - 5, GOLD + 5))).toMatchObject({ outcome: 'fire', side: 'bid' })
  })

  it('a level inside the spread at first sight is being touched now', () => {
    expect(judgePriceAlert(either, q(GOLD - 5, GOLD + 5))).toEqual({ outcome: 'fire', approach: 'from_below', side: 'ask', quote_scaled: GOLD + 5 })
  })
})

describe('R24 at three decimals', () => {
  it('reads the level and the quote in the same integers: 151.250 against 151.249 and 151.250', () => {
    const yen = alert({ symbol: 'USDJPY', price_scaled: YEN, price_scale: 1000 })
    expect(judgePriceAlert(yen, q(YEN - 9, YEN - 1))).toMatchObject({ outcome: 'wait' })
    expect(judgePriceAlert(yen, q(YEN - 8, YEN))).toMatchObject({ outcome: 'fire', quote_scaled: YEN })
  })
})

describe('setting an alert against the price now', () => {
  it.each([
    ['up', q(GOLD - 20, GOLD - 1), null],
    ['up', q(GOLD - 20, GOLD), 'already-above'],
    ['down', q(GOLD + 1, GOLD + 20), null],
    ['down', q(GOLD, GOLD + 20), 'already-below'],
    ['either', q(GOLD - 20, GOLD - 1), null],
    ['either', q(GOLD + 1, GOLD + 20), null],
    ['either', q(GOLD - 1, GOLD + 1), 'at-level'],
  ] as const)('%s at %j → %s', (direction, quote, refusal) => {
    expect(refusalAtSetting(direction, GOLD, quote)).toBe(refusal)
  })

  it('names the side an either alert will wait on', () => {
    expect(approachFrom('either', GOLD, q(GOLD - 20, GOLD - 10))).toBe('from_below')
    expect(approachFrom('either', GOLD, q(GOLD + 10, GOLD + 20))).toBe('from_above')
  })
})

describe('R24, the alert stored', () => {
  it('is level 2, about the one alert, at its arming as the step, with the figures its sentence reads', () => {
    expect(priceAlert(alert({ armed_count: 3, note: 'سقف دیروز' }), { outcome: 'fire', approach: 'from_below', side: 'ask', quote_scaled: GOLD + 2 })).toEqual({
      rule: 'R24', level: 2, subject: 'PRICE:00000000-0000-4000-8000-000000000001', step: 3,
      measured: { symbol: 'XAUUSD', price_scale: 100, level_scaled: GOLD, quote_scaled: GOLD + 2, side: 'ask', direction: 'up', note: 'سقف دیروز' },
    })
  })
})

describe('the end of the broker day', () => {
  it('expires an alert of one day once its broker day has ended, and never a «چندروزه» one', () => {
    expect(hasExpired(alert(), '2026-10-14')).toBe(false)
    expect(hasExpired(alert(), '2026-10-15')).toBe(true)
    expect(hasExpired(alert({ multi_day: 1 }), '2026-10-20')).toBe(false)
  })
})
