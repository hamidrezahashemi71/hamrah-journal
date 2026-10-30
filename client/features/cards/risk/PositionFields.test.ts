import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import { LanguageContext } from '../../../app/locale/useWords.ts'
import { PositionFields, type PositionFieldsSource } from './PositionFields.tsx'

/**
 * **The keyboard path through a plan's prices** (PLAN-3 item 4, S3): Tab runs entry → stop → target, with nothing
 * focusable between them — «قیمت لحظه‌ای» sits above the three, and a built plan's source labels under them are text.
 * Rendered without a DOM (D-034): the markup's order is the Tab order, since no box sets a `tabIndex`.
 *
 * Red-proof, against this file alone: `entryAside` drawn back under the prices turned the first case red.
 */
const GOLD = { account_id: '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803', symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 } as unknown as Instrument
const POSITION = {
  instruments: [GOLD], instrument: GOLD, symbol: 'XAUUSD', setSymbol: () => undefined, direction: 'SHORT', setDirection: () => undefined,
  draft: { entryScaled: 417_660, stopScaled: 417_810, targetScaled: 416_500 },
  texts: { entry: '4176.60', stop: '4178.10', target: '4165.00', riskPct: '', riskMoney: '', volume: '' }, setText: () => undefined,
} as unknown as PositionFieldsSource

const html = (notes: boolean): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(PositionFields, {
  position: POSITION, errors: {},
  entryAside: createElement('button', { type: 'button', 'data-live-entry': '' }),
  ...(notes ? { priceNotes: { entry: createElement('span', null, 'from Yesterday’s high'), stop: createElement('span', null, 'zone edge'), target: createElement('span', null, 'next level') } } : {}),
})))

/** Every focusable element, in document order, by what it is. */
function focusables(markup: string): string[] {
  return [...markup.matchAll(/<(button|input|select|textarea)\b[^>]*>/g)].map(([tag]) => {
    if (tag.includes('data-live-entry')) return 'live'
    const value = /value="([^"]*)"/.exec(tag)?.[1]
    return value === undefined ? (tag.startsWith('<button') ? 'button' : 'box') : `box:${value}`
  })
}

describe('the plan’s prices, by keyboard', () => {
  it('reaches «قیمت لحظه‌ای» before the entry, then entry → stop → target with nothing between', () => {
    const order = focusables(html(false))
    const live = order.indexOf('live')
    const [entry, stop, target] = ['box:4176.60', 'box:4178.10', 'box:4165.00'].map((box) => order.indexOf(box))
    expect(live).toBeGreaterThanOrEqual(0)
    expect(live).toBeLessThan(entry ?? -1)
    expect([stop, target]).toEqual([(entry ?? 0) + 1, (entry ?? 0) + 2])
  })

  it('adds nothing focusable with a built plan’s source labels', () => {
    expect(focusables(html(true))).toEqual(focusables(html(false)))
    expect(html(true)).toContain('data-price-note="stop"')
  })
})
