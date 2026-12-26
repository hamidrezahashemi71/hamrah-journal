import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Card } from '../../../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { LanguageContext } from '../../../../../app/locale/useWords.ts'
import { PlanPrices } from '../prices/PlanPrices.tsx'
import { stripLine } from '../strip/orderStrip.ts'
import { halvesOf, ordersOfPlan } from './halves.ts'
import { PLAN_PARTS_WORDS } from './locale/index.ts'
import { PlanHalves } from './PlanHalves.tsx'

/**
 * **A two-target plan's card** (PLAN-PARTS-2, D-1236): each half's lots, target and R:R, §P6's two lines, and one order to
 * copy per half. Red-proofs, this file alone: the second half given the total; its R:R worked from the first target; one
 * strip for the whole plan; a §P6 line left out.
 */
const PLAN = {
  symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 416_000,
  volume_lots_hundredths: 17, target2_price_scaled: 417_000, part1_lots_hundredths: 9,
} as Card
const ONE = { ...PLAN, target2_price_scaled: null, part1_lots_hundredths: null }
const GOLD = [{ symbol: 'XAUUSD', price_scale: 100 } as Instrument]
const text = (html: string): string => html.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ').trim()
const drawn = (card: Card, language: 'fa' | 'en'): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(PlanHalves, { card, instruments: GOLD })))

describe('a two-target plan’s halves', () => {
  it('are its lots parted, each at its own target and R:R', () => {
    expect(halvesOf(PLAN)).toEqual([{ half: 1, lots: 9, targetScaled: 416_000, rrHundredths: 100 }, { half: 2, lots: 8, targetScaled: 417_000, rrHundredths: 200 }])
    expect(halvesOf({ ...PLAN, stop_price_scaled: null }).map((half) => half.rrHundredths)).toEqual([null, null])
  })

  it('are said on the card, and what stays his by hand under them, in both languages', () => {
    expect(text(drawn(PLAN, 'en'))).toBe(`First half Size 0.09 Target 4160.00 R:R 1.00 Second half Size 0.08 Target 4170.00 R:R 2.00 ${PLAN_PARTS_WORDS.en.card.stopByHand} ${PLAN_PARTS_WORDS.en.card.notDrawn}`)
    const fa = text(drawn(PLAN, 'fa'))
    expect(fa).toContain('نیمهٔ دوم حجم 0.08 حد سود 4170.00 R:R 2.00')
    expect(fa).toContain('پس از هدف اول، حد ضرر نیمهٔ دوم را خودتان به نقطهٔ ورود ببرید — اجراکننده پوزیشن باز را تغییر نمی‌دهد.')
    expect(fa).toContain('هدف دوم روی چارت متاتریدر کشیده نمی‌شود')
  })

  it('are nothing on a one-target plan, whose one order is the plan itself', () => {
    expect(drawn(ONE, 'fa')).toBe('')
    expect(ordersOfPlan(ONE)).toEqual([ONE])
    expect(ordersOfPlan(ONE)[0]).toBe(ONE)
  })

  it('are copied into MetaTrader as two orders, never the whole volume at the first target', () => {
    expect(ordersOfPlan(PLAN).map((order) => stripLine(order, { price_scale: 100 }, 'BUY_LIMIT')))
      .toEqual(['Buy Limit\t0.09\t4150.00\t4140.00\t4160.00', 'Buy Limit\t0.08\t4150.00\t4140.00\t4170.00'])
  })

  it('show the second target on the folded card, after the first', () => {
    const html = renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(PlanPrices, { card: PLAN, instruments: GOLD })))
    expect(text(html)).toBe('E 4150.00 SL 4140.00 TP 4160.00 TP2 4170.00')
    expect(html).toContain('حد سود 4160.00، هدف دوم 4170.00')
  })
})
