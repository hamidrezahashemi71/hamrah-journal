import { describe, expect, it } from 'vitest'

import { formatMinor, formatMinorForInput, netMinor, parseMoneyToMinor } from './money.ts'

describe('parseMoneyToMinor', () => {
  it.each([
    { input: '0', expected: 0 },
    { input: '1', expected: 100 },
    { input: '125.50', expected: 12_550 },
    { input: '125.5', expected: 12_550 },
    { input: '0.07', expected: 7 },
    { input: '1000000', expected: 100_000_000 },
    { input: '-42.10', expected: -4_210 },
    { input: '  12.34  ', expected: 1_234 },
    { input: '12,34', expected: 1_234 },
  ])('parses $input to $expected minor units', ({ input, expected }) => {
    expect(parseMoneyToMinor(input)).toBe(expected)
  })

  /**
   * The reason this parses the string instead of `Math.round(parseFloat(x) * 100)`.
   *
   * Each of these scales to a value *just below* the exact half-cent — `1.005 * 100` is
   * `100.49999999999999` — so the float route rounds DOWN and quietly loses a cent, where the
   * digits plainly say round up. `viaFloat` is computed here rather than hard-coded, so if a
   * future engine ever changes this the test says so instead of going quietly stale.
   *
   * Note the failure is not uniform: `8.615 * 100` lands just *above* the half and comes out
   * right. That unpredictability is the point — you cannot reason about which values are safe,
   * so the float route is not used at all.
   */
  it.each([
    { input: '1.005', halfUp: 101 },
    { input: '1.015', halfUp: 102 },
    { input: '1.025', halfUp: 103 },
    { input: '1.035', halfUp: 104 },
  ])('$input would lose a cent through the float route', ({ input, halfUp }) => {
    const viaFloat = Math.round(Number.parseFloat(input) * 100)
    expect(viaFloat).toBe(halfUp - 1)

    // Ours refuses the input instead of picking a cent on the user's behalf.
    expect(() => parseMoneyToMinor(input)).toThrow(/two decimal/)
  })

  it.each(['', 'abc', '12.', '.5', '1.2.3', '12.345', '1e3', '٣٤', '12 34', '+5'])(
    'refuses %p rather than guessing',
    (input) => {
      expect(() => parseMoneyToMinor(input)).toThrow()
    },
  )

  it('never produces negative zero', () => {
    // -0 survives arithmetic and would quietly break any later Object.is or Math.sign check.
    for (const input of ['-0', '-0.00', '-0.0']) {
      expect(Object.is(parseMoneyToMinor(input), 0)).toBe(true)
    }
  })

  it('never produces a non-integer', () => {
    for (const input of ['0.01', '99.99', '-0.01', '123456.78']) {
      expect(Number.isInteger(parseMoneyToMinor(input))).toBe(true)
    }
  })

  it('round-trips through the formatter', () => {
    for (const input of ['0.00', '125.50', '-42.10', '1000000.00']) {
      expect(formatMinor(parseMoneyToMinor(input))).toBe(
        input.replace(/\B(?=(\d{3})+(?!\d))/g, ',').replace('-,', '-'),
      )
    }
  })
})

describe('formatMinor', () => {
  it.each([
    { minor: 0, expected: '0.00' },
    { minor: 7, expected: '0.07' },
    { minor: 70, expected: '0.70' },
    { minor: 12_550, expected: '125.50' },
    { minor: -4_210, expected: '-42.10' },
    { minor: 100_000_000, expected: '1,000,000.00' },
    { minor: -100_000_000, expected: '-1,000,000.00' },
    { minor: 1, expected: '0.01' },
    { minor: -1, expected: '-0.01' },
  ])('formats $minor as $expected', ({ minor, expected }) => {
    expect(formatMinor(minor)).toBe(expected)
  })

  it('keeps Latin numerals whatever the ambient locale (UX rule 5)', () => {
    expect(formatMinor(12_550)).toMatch(/^[\d,.]+$/)
  })

  it('refuses a non-integer, because that means money went through a float somewhere', () => {
    expect(() => formatMinor(12.5)).toThrow()
  })
})

describe('formatMinorForInput', () => {
  it.each([
    { minor: 0, expected: '0.00' },
    { minor: 7, expected: '0.07' },
    { minor: 12_550, expected: '125.50' },
    { minor: 1_000_000, expected: '10000.00' },
    { minor: -4_210, expected: '-42.10' },
  ])('renders $minor as $expected, ungrouped', ({ minor, expected }) => {
    expect(formatMinorForInput(minor)).toBe(expected)
  })

  /**
   * The reason this exists at all. `formatMinor` groups thousands for reading, and a grouped
   * string cannot be parsed back — so seeding an edit form with it would make an account that
   * saved once fail to save the second time.
   */
  it('round-trips through the parser, where the display formatter would not', () => {
    for (const minor of [0, 1, 99, 12_550, 1_000_000, -4_210, 123_456_789]) {
      expect(parseMoneyToMinor(formatMinorForInput(minor))).toBe(minor)
    }

    expect(formatMinor(1_000_000)).toBe('10,000.00')
    expect(() => parseMoneyToMinor(formatMinor(1_000_000))).toThrow()
  })

  it('refuses a non-integer, because that means money went through a float somewhere', () => {
    expect(() => formatMinorForInput(12.5)).toThrow()
  })
})

describe('netMinor', () => {
  it.each([
    { profit_minor: 12_550, loss_minor: 0, expected: 12_550 },
    { profit_minor: 0, loss_minor: 4_210, expected: -4_210 },
    { profit_minor: 1_000, loss_minor: 250, expected: 750 },
    { profit_minor: 0, loss_minor: 0, expected: 0 },
  ])('nets $profit_minor − $loss_minor to $expected', ({ profit_minor, loss_minor, expected }) => {
    expect(netMinor({ id: 'r', profit_minor, loss_minor })).toBe(expected)
  })

  /**
   * **A balance-affecting card with no money is not worth zero.** It was, as `profit_minor ?? 0`, and
   * that turned a row three layers refuse into a card silently absent from the balance. Now it says so.
   */
  it.each([
    { profit_minor: null, loss_minor: 0 },
    { profit_minor: 0, loss_minor: null },
    { profit_minor: null, loss_minor: null },
  ])('throws on profit $profit_minor / loss $loss_minor rather than counting it as zero', (columns) => {
    expect(() => netMinor({ id: 'r-1', ...columns })).toThrow(/r-1 moves the balance but carries no profit or loss/)
  })
})
