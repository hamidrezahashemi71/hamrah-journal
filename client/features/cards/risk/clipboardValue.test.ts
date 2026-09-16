import { describe, expect, it } from 'vitest'

import { parseDecimalToScaled } from '../../../../shared/price.ts'
import { clipboardValueOf, COPY_FIELDS, type CopyField, type CopySource } from './clipboardValue.ts'

/**
 * **Every copied string, parsed back as a number, equals the record value it came from** (14b, D-207).
 *
 * The clipboard feeds MetaTrader's order ticket, where `439412` is accepted without complaint as a price nothing
 * like the plan's. So the assertion is made in record space, the way `e2e/screen-vs-row.ts` reads a screen: parse
 * the copied text at the field's own scale and compare the integer. Scales 1 to 100000 cover gold's two decimals,
 * a three-decimal index, a five-decimal pair, and a whole-number quote. The function takes no language, so there
 * is nothing a locale can do to its output; `e2e/copy-plan.spec.ts` checks the two languages agree on screen.
 */

const PLAIN_NUMBER = /^\d+(?:\.\d+)?$/

/** The scale each field is recorded at: volume in hundredths of a lot, prices at the instrument's own. */
const scaleOf = (field: CopyField, priceScale: number): number => (field === 'volume' ? 100 : priceScale)

const VALUES = [1, 5, 9, 10, 99, 100, 101, 1_000, 99_999, 100_000, 116_752, 439_412, 440_000, 1_234_567, Number.MAX_SAFE_INTEGER]
const SCALES = [1, 10, 100, 1_000, 100_000]

const source = (value: number | null): CopySource => ({
  volume_lots_hundredths: value,
  entry_price_scaled: value,
  stop_price_scaled: value,
  target_price_scaled: value,
})

describe('clipboardValueOf', () => {
  for (const priceScale of SCALES) {
    it(`copies the record value, as a plain number, at a price scale of ${String(priceScale)}`, () => {
      for (const value of VALUES) {
        for (const field of COPY_FIELDS) {
          const copied = clipboardValueOf(field, source(value), { price_scale: priceScale })
          const where = `${field} ${String(value)} at ${String(priceScale)}`
          expect(copied, where).not.toBeNull()
          expect(copied, `${where}: digits and one point, nothing else`).toMatch(PLAIN_NUMBER)
          expect(parseDecimalToScaled(copied ?? '', scaleOf(field, priceScale), field), `${where}: reads back as the row`).toBe(value)
        }
      }
    })
  }

  it('writes what he would have typed, on gold and on a five-decimal pair', () => {
    const plan: CopySource = {
      volume_lots_hundredths: 150,
      entry_price_scaled: 335_842,
      stop_price_scaled: 335_210,
      target_price_scaled: 337_130,
    }
    const gold = { price_scale: 100 }
    expect(COPY_FIELDS.map((field) => clipboardValueOf(field, plan, gold))).toEqual(['1.50', '3358.42', '3352.10', '3371.30'])

    const pair: CopySource = { volume_lots_hundredths: 4, entry_price_scaled: 116_752, stop_price_scaled: 116_500, target_price_scaled: 117_000 }
    const eurusd = { price_scale: 100_000 }
    expect(COPY_FIELDS.map((field) => clipboardValueOf(field, pair, eurusd))).toEqual(['0.04', '1.16752', '1.16500', '1.17000'])
  })

  it('has nothing to copy from an empty box — never a zero or an empty string', () => {
    for (const field of COPY_FIELDS) {
      expect(clipboardValueOf(field, source(null), { price_scale: 100 }), field).toBeNull()
    }
  })

  it('copies the four boxes the order ticket asks for, in its order', () => {
    expect(COPY_FIELDS).toEqual(['volume', 'entry', 'stop', 'target'])
  })
})
