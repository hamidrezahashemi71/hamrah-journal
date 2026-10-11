import { describe, expect, it } from 'vitest'

import { exitPriceText, slippageText } from './exitFacts.ts'

/**
 * The two texts of an exit (EXIT-PRICE part 1). Expected strings are written by hand.
 * Red first, against this file alone: with the sign taken from `scaled <= 0` a fill at the level read `−0.00`.
 */
describe('exitPriceText', () => {
  it('prints the price at the card’s own scale', () => {
    expect(exitPriceText({ exit_price_scaled: 416_098, exit_price_scale: 100 })).toBe('4160.98')
    expect(exitPriceText({ exit_price_scaled: 116_752, exit_price_scale: 100_000 })).toBe('1.16752')
    expect(exitPriceText({ exit_price_scaled: 467_215, exit_price_scale: 10 })).toBe('46721.5')
    expect(exitPriceText({ exit_price_scaled: 415_200, exit_price_scale: 100 })).toBe('4152.00')
  })

  it('is null when the card holds none — a typed result, a card from an older server, no card', () => {
    expect(exitPriceText({ exit_price_scaled: null, exit_price_scale: null })).toBeNull()
    expect(exitPriceText({})).toBeNull()
    expect(exitPriceText(undefined)).toBeNull()
  })
})

describe('slippageText', () => {
  it('signs worse with a real minus and better with a plus', () => {
    expect(slippageText({ against: 'STOP', scaled: -25 }, 100)).toBe('−0.25')
    expect(slippageText({ against: 'TARGET', scaled: 10 }, 100)).toBe('+0.10')
    expect(slippageText({ against: 'STOP', scaled: -12 }, 100_000)).toBe('−0.00012')
    expect(slippageText({ against: 'TARGET', scaled: 3 }, 10)).toBe('+0.3')
  })

  it('prints a fill exactly at the level as a plain zero, with no sign', () => {
    expect(slippageText({ against: 'STOP', scaled: 0 }, 100)).toBe('0.00')
  })
})
