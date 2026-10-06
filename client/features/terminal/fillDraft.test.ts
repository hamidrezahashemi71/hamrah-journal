import { describe, expect, it } from 'vitest'

import { EMPTY_FILL_DRAFT, readFillDraft, type FillDraft } from './fillDraft.ts'

/**
 * **What he types on `#/terminal`, becoming the integers the journal stores** (day 20).
 *
 * The worked case is his own fill: position 385735537, 0.01 lot, 4146.74 → 4152.00, $5.26 — typed as he
 * would type it, off the terminal's History tab.
 */

const LOGIN = 53_196_379
const GOLD = 100

function typed(overrides: Partial<FillDraft> = {}): FillDraft {
  return { ticket: '385735537', volume: '0.01', open: '4146.74', close: '4152.00', profit: '5.26', ...overrides }
}

describe('reading a typed fill', () => {
  it('reads his own fill into the payload the route takes', () => {
    expect(readFillDraft(typed(), GOLD, LOGIN)).toEqual({
      ok: true,
      fill: {
        login: LOGIN,
        ticket: 'POSITION:385735537',
        open_price_scaled: 414_674,
        close_price_scaled: 415_200,
        volume_lots_hundredths: 1,
        profit_minor: 526,
      },
    })
  })

  /** The namespace is added here and never typed, so he cannot enter a ticket that means two things. */
  it('names the ticket a POSITION, from digits alone', () => {
    const read = readFillDraft(typed({ ticket: ' 385735537 ' }), GOLD, LOGIN)
    expect(read.ok && read.fill.ticket).toBe('POSITION:385735537')
  })

  it('takes the login from its argument, never from the boxes', () => {
    const read = readFillDraft(typed(), GOLD, 53_080_421)
    expect(read.ok && read.fill.login).toBe(53_080_421)
  })

  /** A loss is typed with its minus, and proves the multiplier just as well. */
  it('reads a losing fill', () => {
    const read = readFillDraft(typed({ open: '4152.00', close: '4146.74', profit: '-5.26' }), GOLD, LOGIN)
    expect(read.ok && read.fill.profit_minor).toBe(-526)
  })

  /** A comma is what a Farsi keyboard gives for a decimal separator, and the parsers already take it. */
  it('reads a comma as the decimal separator', () => {
    const read = readFillDraft(typed({ profit: '5,26' }), GOLD, LOGIN)
    expect(read.ok && read.fill.profit_minor).toBe(526)
  })
})

describe('a typed fill that does not read', () => {
  it.each([
    ['ticket', { ticket: '' }],
    ['ticket', { ticket: 'POSITION:385735537' }],
    ['ticket', { ticket: '385 735 537' }],
    ['ticket', { ticket: '0' }],
    ['volume', { volume: '' }],
    ['volume', { volume: '0' }],
    ['volume', { volume: 'نیم' }],
    ['open', { open: '4146.745' }],
    ['close', { close: '' }],
    ['profit', { profit: '' }],
    ['profit', { profit: '0' }],
    ['profit', { profit: '0.00' }],
    ['profit', { profit: '5.263' }],
  ])('names %s as the box to fix', (field, broken) => {
    expect(readFillDraft(typed(broken), GOLD, LOGIN)).toEqual({ ok: false, field })
  })

  /** Gold is quoted to two decimals, so a third is refused rather than rounded on his behalf (D-097). */
  it('refuses a price with more decimals than the instrument has', () => {
    expect(readFillDraft(typed({ close: '4152.001' }), GOLD, LOGIN)).toEqual({ ok: false, field: 'close' })
  })

  /** The same price at a five-decimal scale reads, so the refusal above is the scale and not the digits. */
  it('accepts those decimals at a scale that holds them', () => {
    expect(readFillDraft(typed({ open: '1.16752', close: '1.16252' }), 100_000, LOGIN).ok).toBe(true)
  })

  it('names the ticket first on an empty form, so he starts at the top', () => {
    expect(readFillDraft(EMPTY_FILL_DRAFT, GOLD, LOGIN)).toEqual({ ok: false, field: 'ticket' })
  })
})
