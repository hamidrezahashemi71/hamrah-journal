import { describe, expect, it } from 'vitest'

import { decimalsFor, formatScaled, parsePriceToScaled } from './price.ts'

/** His whole trading universe today is the first of these; the second is why the scale is a column. */
const XAUUSD = 100
const EURUSD = 100_000

describe('decimalsFor', () => {
  it.each([
    { scale: 1, decimals: 0 },
    { scale: 10, decimals: 1 },
    { scale: XAUUSD, decimals: 2 },
    { scale: 1000, decimals: 3 },
    { scale: EURUSD, decimals: 5 },
  ])('reads $scale as $decimals decimal places', ({ scale, decimals }) => {
    expect(decimalsFor(scale)).toBe(decimals)
  })

  /**
   * A scale that is not a power of ten has no sensible number of decimals. Refusing it means a typo
   * in a seeded `instruments` row fails loudly, rather than storing every price for that symbol
   * wrong in a way nothing would ever surface.
   */
  it.each([256, 99, 3, 150])('refuses %i, which is not a power of ten', (scale) => {
    expect(() => decimalsFor(scale)).toThrow(/power of ten/)
  })

  it.each([0, -100, 1.5, Number.NaN])('refuses %p as a scale at all', (scale) => {
    expect(() => decimalsFor(scale)).toThrow(/positive integer/)
  })
})

describe('parsePriceToScaled', () => {
  /**
   * The first row is the verified one. `PHASE2_PLAN_CARD_SPEC.md` §4 checks the instrument constants
   * against a real fill of his: 0.02 lot XAUUSD, 4394.12 -> 4389.41, profit $9.42. These are the two
   * prices in it.
   */
  it.each([
    { typed: '4394.12', scale: XAUUSD, scaled: 439_412 },
    { typed: '4389.41', scale: XAUUSD, scaled: 438_941 },
    { typed: '4394', scale: XAUUSD, scaled: 439_400 },
    { typed: '4394.1', scale: XAUUSD, scaled: 439_410 },
    { typed: '0.50', scale: XAUUSD, scaled: 50 },
    { typed: '1.16752', scale: EURUSD, scaled: 116_752 },
    { typed: '1.1675', scale: EURUSD, scaled: 116_750 },
    { typed: '1', scale: EURUSD, scaled: 100_000 },
  ])('reads $typed at scale $scale as $scaled', ({ typed, scale, scaled }) => {
    expect(parsePriceToScaled(typed, scale)).toBe(scaled)
  })

  /** A comma is what a European keyboard produces, and it means the same thing. */
  it('accepts a comma as the separator, as the money parser does', () => {
    expect(parsePriceToScaled('4394,12', XAUUSD)).toBe(439_412)
  })

  it('trims surrounding space', () => {
    expect(parsePriceToScaled('  4394.12  ', XAUUSD)).toBe(439_412)
  })

  /**
   * **Refused, never rounded — and this is where the float route actually does damage.**
   *
   * The demonstration that `Math.round(parseFloat(x) * scale)` silently picks the wrong unit lives in
   * `shared/money.test.ts`, once, for the whole codebase: it is exactly the **over-precise** input
   * that breaks it, because `1.005 * 100` is `100.49999999999999` and rounds DOWN where the digits
   * plainly say up.
   *
   * It is deliberately not repeated here. Reproducing it would mean calling `parseFloat` in this file
   * and adding a second name to `no-float-money.test.ts`'s sanctioned list — and every entry on that
   * list costs the guard a little of its authority. One rationale, in one place, cross-referenced.
   *
   * What this asserts is the behaviour that makes the rationale unnecessary: an over-precise price is
   * **refused**, so there is no rounding to be right or wrong about. Which matters more here than for
   * money — this is the field that decides the size of the position, and the message he needs is
   * "gold is quoted to 2 decimals", not a number he did not type.
   */
  it('refuses more decimals than the instrument is quoted to', () => {
    expect(() => parsePriceToScaled('4394.125', XAUUSD)).toThrow(/2 decimal places/)
    expect(() => parsePriceToScaled('1.167521', EURUSD)).toThrow(/5 decimal places/)
  })

  /** And within the permitted precision it is exact, which is the whole claim being made. */
  it('reads trailing zeros beyond the scale as the same price, at the same stored integer (D-1212)', () => {
    expect(parsePriceToScaled('6942.60', 10)).toBe(69_426)
    expect(parsePriceToScaled('6942.60', 10)).toBe(parsePriceToScaled('6942.6', 10))
    expect(parsePriceToScaled('4394.1200', 100)).toBe(439_412)
    expect(parsePriceToScaled('44512.00', 1)).toBe(44_512)
    expect(() => parsePriceToScaled('6942.65', 10)).toThrow(/1 decimal places/)
  })

  it('is exact at the full precision each scale allows', () => {
    expect(parsePriceToScaled('4394.99', XAUUSD)).toBe(439_499)
    expect(parsePriceToScaled('1.99999', EURUSD)).toBe(199_999)
    expect(parsePriceToScaled('0.00001', EURUSD)).toBe(1)
  })

  /** There is no such thing as a negative price, so the sign is refused at the parser. */
  it.each(['-4394.12', '+4394.12', '', '   ', 'nonsense', '4394.', '.12', '4 394.12', '4394.12.5'])(
    'refuses %o',
    (typed) => {
      expect(() => parsePriceToScaled(typed, XAUUSD)).toThrow(/not a price/)
    },
  )

  it('refuses a price too large to hold exactly', () => {
    expect(() => parsePriceToScaled('999999999999999999', EURUSD)).toThrow(/too large/)
  })
})

describe('formatScaled', () => {
  it.each([
    { scaled: 439_412, scale: XAUUSD, shown: '4394.12' },
    { scaled: 439_400, scale: XAUUSD, shown: '4394.00' },
    { scaled: 50, scale: XAUUSD, shown: '0.50' },
    { scaled: 5, scale: XAUUSD, shown: '0.05' },
    { scaled: 0, scale: XAUUSD, shown: '0.00' },
    { scaled: 116_752, scale: EURUSD, shown: '1.16752' },
    { scaled: 100_000, scale: EURUSD, shown: '1.00000' },
    { scaled: 7, scale: EURUSD, shown: '0.00007' },
    { scaled: 4394, scale: 1, shown: '4394' },
  ])('shows $scaled at scale $scale as $shown', ({ scaled, scale, shown }) => {
    expect(formatScaled(scaled, scale)).toBe(shown)
  })

  /**
   * **The property that makes one formatter enough** (and the reason this module has no
   * `formatScaledForInput`).
   *
   * `shared/money.ts` needs two functions because `formatMinor` groups thousands and
   * `parseMoneyToMinor` then refuses its own output — D-037, where a saved account would not save a
   * second time. With no grouping there is nothing to get wrong, and this is the assertion that says
   * so. If anyone ever adds grouping here, this test is what fails.
   */
  it('round-trips through the parser, at every scale', () => {
    for (const scale of [1, 10, XAUUSD, 1000, EURUSD]) {
      for (const scaled of [0, 1, 7, 50, 999, 116_752, 439_412]) {
        expect(parsePriceToScaled(formatScaled(scaled, scale), scale)).toBe(scaled)
      }
    }
  })

  it('refuses a value that is not an integer, rather than rendering a float', () => {
    expect(() => formatScaled(439_412.5, XAUUSD)).toThrow(/integer number of scaled units/)
  })
})
