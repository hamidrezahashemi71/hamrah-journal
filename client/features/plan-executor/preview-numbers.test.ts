import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { SendPreview } from '../../../server/executor/service.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { PreviewNumbers } from './PreviewNumbers.tsx'

/** **The send dialog's numbers** (PLAN-PARTS-2, D-1237): one target as it always was; two, a row a half and their sum. */
const ONE: SendPreview = {
  login: 96_440, symbol: 'XAUUSD', side: 'BUY', entry: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05', risk_minor: 5_200, risk_pct_bp: 52,
  rr_hundredths: 200, expires_broker: null,
}
const TWO: SendPreview = {
  ...ONE, tp: null, rr_hundredths: null, lots: '0.17', risk_minor: 17_681, risk_pct_bp: 177,
  halves: [{ tp: '4160.00', lots: '0.09', risk_minor: 9_360, rr_hundredths: 100 }, { tp: '4180.00', lots: '0.08', risk_minor: 8_321, rr_hundredths: 300 }],
}
const drawn = (preview: SendPreview): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(PreviewNumbers, { preview, currency: 'USD' })))
/** A row's cells, as read. */
const cellsOf = (html: string, row: string): string[] => {
  const inside = new RegExp(`<tr ${row}[^>]*>(.*?)</tr>`).exec(html)?.[1] ?? ''
  return [...inside.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map((cell) => (cell[1] ?? '').replace(/<[^>]+>/g, ''))
}

describe('the numbers that will be sent', () => {
  it('one target: the six rows, markup for markup, and no table', () => {
    const pairs = [['Entry', '4150.00'], ['Stop', '4140.00'], ['Target', '4170.00'], ['Lots', '0.05'], ['Risk', '52.00 USD (0.52%)'], ['R:R', '2.00']]
    const html = drawn(ONE).replace(/ class="[^"]*"/g, '')
    expect(html).toBe(`<dl data-executor-preview="true">${pairs.map(([label, value]) => `<div><dt>${String(label)}</dt><dd dir="ltr">${String(value)}</dd></div>`).join('')}</dl>`)
  })
  it('two targets: each half’s target, lots, R:R and risk, then the plan’s own total', () => {
    const html = drawn(TWO)
    expect(cellsOf(html, 'data-executor-half="1"')).toEqual(['First half', '4160.00', '0.09', '1.00', '93.60 USD'])
    expect(cellsOf(html, 'data-executor-half="2"')).toEqual(['Second half', '4180.00', '0.08', '3.00', '83.21 USD'])
    expect(cellsOf(html, 'data-executor-halves-sum')).toEqual(['Both halves', '', '0.17', '', '176.81 USD (1.77%)'])
    expect(html, 'what the halves share, and no single target').toContain('<dt>Stop</dt>')
    expect(html).not.toContain('<dt>Target</dt>')
  })
  it('a risk nobody knows is said as such in every row, never as zero', () => {
    const html = drawn({ ...TWO, risk_minor: null, risk_pct_bp: null, halves: [{ ...TWO.halves![0], risk_minor: null }, { ...TWO.halves![1], risk_minor: null }] })
    expect(cellsOf(html, 'data-executor-half="2"').at(-1)).toBe('—')
    expect(cellsOf(html, 'data-executor-halves-sum').at(-1)).toBe('—')
  })
})
