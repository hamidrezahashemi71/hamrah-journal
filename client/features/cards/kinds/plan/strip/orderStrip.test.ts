import { describe, expect, it } from 'vitest'

import { orderTypeOf, stripLine, stripPieces, type StripSource } from './orderStrip.ts'

/**
 * **The order strip's text** (WRAP-1 item 4b): what each piece copies, the one line «کپی همه» copies, and the order
 * type MetaTrader's dialog asks for — Limit or Stop by where the plan's entry sits against the side that fills it.
 * Gold at three decimals is FeneFX's (`4170.385`); two decimals is the Alpari demo's.
 */
const GOLD_3 = { price_scale: 1000 }
const GOLD_2 = { price_scale: 100 }

const SELL_PLAN: StripSource = {
  direction: 'SHORT', volume_lots_hundredths: 368, entry_price_scaled: 4_170_385, stop_price_scaled: 4_173_123, target_price_scaled: 4_164_520,
}
const BUY_PLAN: StripSource = {
  direction: 'LONG', volume_lots_hundredths: 5, entry_price_scaled: 439_412, stop_price_scaled: 438_941, target_price_scaled: 440_354,
}

describe('the order type, from the live quote', () => {
  // A sell fills at the Bid: above it is a Sell Limit, below it a Sell Stop.
  it.each([
    ['above the Bid', { bid_scaled: 4_169_000, ask_scaled: 4_169_200 }, 'SELL_LIMIT'],
    ['below the Bid', { bid_scaled: 4_171_000, ask_scaled: 4_171_200 }, 'SELL_STOP'],
    ['at the Bid', { bid_scaled: 4_170_385, ask_scaled: 4_170_585 }, 'SELL'],
  ] as const)('a sell with its entry %s', (_label, quote, type) => {
    expect(orderTypeOf('SHORT', 4_170_385, quote)).toBe(type)
  })

  // A buy fills at the Ask: below it is a Buy Limit, above it a Buy Stop. The Bid is not what a buy is judged by.
  it.each([
    ['below the Ask', { bid_scaled: 439_400, ask_scaled: 439_430 }, 'BUY_LIMIT'],
    ['above the Ask, though below the Bid would say otherwise', { bid_scaled: 439_380, ask_scaled: 439_410 }, 'BUY_STOP'],
    ['at the Ask', { bid_scaled: 439_380, ask_scaled: 439_412 }, 'BUY'],
  ] as const)('a buy with its entry %s', (_label, quote, type) => {
    expect(orderTypeOf('LONG', 439_412, quote)).toBe(type)
  })

  it('is the plain side when there is no fresh quote, or no entry', () => {
    expect(orderTypeOf('SHORT', 4_170_385, null)).toBe('SELL')
    expect(orderTypeOf('LONG', null, { bid_scaled: 1, ask_scaled: 2 })).toBe('BUY')
  })
})

describe('the pieces, in the order MetaTrader’s dialog asks for them', () => {
  it('reads «Sell Limit · 3.68 · 4170.385 · SL 4173.123 · TP 4164.520» at three decimals', () => {
    expect(stripPieces(SELL_PLAN, GOLD_3, 'SELL_LIMIT')).toEqual([
      { part: 'type', prefix: null, value: 'Sell Limit' },
      { part: 'volume', prefix: null, value: '3.68' },
      { part: 'entry', prefix: null, value: '4170.385' },
      { part: 'stop', prefix: 'SL', value: '4173.123' },
      { part: 'target', prefix: 'TP', value: '4164.520' },
    ])
  })

  /** The same order for a buy — SL then TP — though its stop is below the entry and its target above. */
  it('keeps SL before TP on a buy, at two decimals, with lots of two decimals', () => {
    expect(stripPieces(BUY_PLAN, GOLD_2, 'BUY_STOP').map((piece) => `${piece.prefix ?? ''}${piece.value}`))
      .toEqual(['Buy Stop', '0.05', '4394.12', 'SL4389.41', 'TP4403.54'])
  })

  it('leaves out a figure the plan does not have', () => {
    const pieces = stripPieces({ ...SELL_PLAN, target_price_scaled: null }, GOLD_3, 'SELL')
    expect(pieces.map((piece) => piece.part)).toEqual(['type', 'volume', 'entry', 'stop'])
  })
})

describe('«کپی همه» — one tab-separated line of bare values', () => {
  it('holds the type and the four numbers, no SL or TP, no separator, no unit', () => {
    expect(stripLine(SELL_PLAN, GOLD_3, 'SELL_LIMIT')).toBe('Sell Limit\t3.68\t4170.385\t4173.123\t4164.520')
  })

  /** A missing figure keeps its column, so a paste never moves the stop into the target's box. */
  it('keeps the column of a missing figure', () => {
    expect(stripLine({ ...BUY_PLAN, stop_price_scaled: null }, GOLD_2, 'BUY')).toBe('Buy\t0.05\t4394.12\t\t4403.54')
  })
})
