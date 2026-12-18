import { describe, expect, it } from 'vitest'

import en from '../locale/en.ts'
import fa from '../locale/fa.ts'
import {
  explainPrice,
  explainScaled,
  formatLots,
  formatPct,
  formatRr,
  HUNDREDTHS_SCALE,
  parsePositiveScaled,
  parseRiskMoneyMinor,
  parseRiskPctBp,
} from './format.ts'

/** XAUUSD. Two decimals, which is the precision every message below is about. */
const GOLD = 100

describe('parsing while he types', () => {
  it('reads a price at the instrument scale', () => {
    expect(parsePositiveScaled('4394.12', GOLD, 'price')).toBe(439_412)
  })

  /**
   * `4394.` is not a mistake, it is someone halfway through typing `4394.12`. Without this the
   * derived figures blank for exactly one keystroke every time a decimal point is typed, which
   * reads as the form flickering rather than as it working.
   */
  it('tolerates a trailing separator, because that is a person mid-keystroke', () => {
    expect(parsePositiveScaled('4394.', GOLD, 'price')).toBe(439_400)
    expect(parsePositiveScaled('4394,', GOLD, 'price')).toBe(439_400)
  })

  it('gives null for an empty box, which is a value he does not have', () => {
    expect(parsePositiveScaled('', GOLD, 'price')).toBeNull()
    expect(parsePositiveScaled('   ', GOLD, 'price')).toBeNull()
  })

  /** `ScaledPriceSchema` and `VolumeLotsSchema` are both positive: zero is not a value here. */
  it('refuses zero for a price or a volume', () => {
    expect(parsePositiveScaled('0', GOLD, 'price')).toBeNull()
    expect(parsePositiveScaled('0.00', HUNDREDTHS_SCALE, 'volume')).toBeNull()
  })

  it('reads a volume in hundredths of a lot', () => {
    expect(parsePositiveScaled('0.04', HUNDREDTHS_SCALE, 'volume')).toBe(4)
    expect(parsePositiveScaled('1', HUNDREDTHS_SCALE, 'volume')).toBe(100)
  })

  /** `1.00%` is 100 basis points. Zero is legal — `RiskPctBpSchema` is nonnegative. */
  it('reads a risk percentage into basis points, zero included', () => {
    expect(parseRiskPctBp('1.00')).toBe(100)
    expect(parseRiskPctBp('0.5')).toBe(50)
    expect(parseRiskPctBp('0')).toBe(0)
  })

  it('reads risk money through the one money parser', () => {
    expect(parseRiskMoneyMinor('125.50')).toBe(12_550)
    expect(parseRiskMoneyMinor('')).toBeNull()
    expect(parseRiskMoneyMinor('not money')).toBeNull()
  })
})

describe('trailing zeros beyond a box’s decimals (D-1212)', () => {
  it('are the same price, the same lots, the same percent — and nothing is refused', () => {
    expect(parsePositiveScaled('4394.1200', GOLD, 'price')).toBe(439_412)
    expect(parsePositiveScaled('0.040', HUNDREDTHS_SCALE, 'volume')).toBe(4)
    expect(parseRiskPctBp('0.750')).toBe(75)
    expect(explainPrice('4408.250', GOLD)).toBeNull()
    expect(explainScaled('0.120', HUNDREDTHS_SCALE, 'volume')).toBeNull()
  })

  it('money drops none: the box is refused for its decimals, in both languages', () => {
    for (const typed of ['12.340', '4,100', '-5.000', '12.345']) {
      expect(en.refuse.money(typed), typed).toMatch(/at most two decimal places/)
      expect(fa.refuse.money(typed), typed).toBe(`مبلغ حداکثر دو رقم اعشار دارد: ${typed}`)
    }
    expect(fa.refuse.money('12x')).toBe('این مبلغ معتبر نیست: 12x')
    expect(fa.refuse.money('4,10')).toBeNull()
  })
})

/**
 * **The defect a browser found on the day this was written, and the guard that closes it.**
 *
 * While he types, an unparseable box is "nothing yet" and that is right. At *save* time the same
 * null means the value is being dropped — and it was: typing `4408.253` into a target on gold left
 * the digits in the box, saved the card, and stored no target at all, silently. Every test passed,
 * because a null target is a valid target.
 *
 * These are the assertions that make the save refuse instead.
 */
describe('explaining a box that will not parse', () => {
  it('says nothing about an empty box', () => {
    expect(explainPrice('', GOLD)).toBeNull()
    expect(explainScaled('', HUNDREDTHS_SCALE, 'volume')).toBeNull()
  })

  it('says nothing about a box that parses', () => {
    expect(explainPrice('4394.12', GOLD)).toBeNull()
    expect(explainPrice('4394.', GOLD)).toBeNull()
  })

  /**
   * The message he actually needs. The digits are fine and only the precision is wrong, so
   * "not a price" would send him looking for a typo that is not there.
   */
  it('names the instrument precision when there are too many decimals', () => {
    expect(explainPrice('4408.253', GOLD)).toMatch(/2 decimal places/)
  })

  it('says it is not a price when it is not a number at all', () => {
    expect(explainPrice('abc', GOLD)).toMatch(/not a price/)
    expect(explainPrice('-5', GOLD)).toMatch(/not a price/)
  })

  it('explains a volume and a percentage in their own words', () => {
    expect(explainScaled('0.123', HUNDREDTHS_SCALE, 'volume')).toMatch(/volume/)
    expect(explainScaled('1.0O', HUNDREDTHS_SCALE, 'percentage')).toMatch(/percentage/)
  })
})

describe('formatting the derived figures', () => {
  it('reads an R:R to two places', () => {
    expect(formatRr(200)).toBe('2.00')
    expect(formatRr(353)).toBe('3.53')
  })

  it('reads a percentage with its sign', () => {
    expect(formatPct(99)).toBe('0.99%')
    expect(formatPct(100)).toBe('1.00%')
  })

  it('reads a lot size in hundredths', () => {
    expect(formatLots(21)).toBe('0.21')
    expect(formatLots(100)).toBe('1.00')
  })
})
