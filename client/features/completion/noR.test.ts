import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Completion, NoRRow } from '../../../shared/schemas/completion.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import fa from './locale/fa.ts'
import { NoRSection } from './NoRRows.tsx'
import { previewOf, secondsLeftOf, stripEndsAt } from './noR.ts'

/**
 * **«تکمیل داده‌ها»'s second section** (PLAYS-1C, D-1002) — the pure box and the markup (static, no jsdom: D-034). The box
 * reads the amount digit by digit and previews `r`'s own rounding over the trade's net; the section draws each trade's
 * cause in words, the box on an untyped row, the typed line on a typed one; nothing typed on the card is this file's
 * (the card has nothing — `screen-vs-row.ts`).
 *
 * Red-proofs, each against this file alone: the preview rounding half to even (2.525 → 2.52R); a third decimal rounded
 * for him; the typed row drawn with a box.
 */
describe('the box’s preview (his PLAYS-1B Q3)', () => {
  it('previews the R the amount gives — the export’s own rounding, half away from zero', () => {
    expect(previewOf('50', -600)).toEqual({ status: 'r', risk_minor: 5_000, r_hundredths: -12 })
    expect(previewOf('5.00', -600)).toEqual({ status: 'r', risk_minor: 500, r_hundredths: -120 })
    expect(previewOf(' 5,00 ', -600)).toEqual({ status: 'r', risk_minor: 500, r_hundredths: -120 })
    expect(previewOf('10.00', 2_525)).toEqual({ status: 'r', risk_minor: 1_000, r_hundredths: 253 })
    expect(previewOf('10.00', -2_525)).toEqual({ status: 'r', risk_minor: 1_000, r_hundredths: -253 })
    expect(previewOf('10.00', -4)).toEqual({ status: 'r', risk_minor: 1_000, r_hundredths: 0 })
  })

  it('reads nothing from an empty box, and no amount from 0, a sign, a third decimal or words', () => {
    expect(previewOf('', -600)).toEqual({ status: 'empty' })
    expect(previewOf('   ', -600)).toEqual({ status: 'empty' })
    for (const text of ['0', '0.00', '-5', '12.345', '1.005', 'fifty', '5.', '1,000', '100000000000000']) expect(previewOf(text, -600), text).toEqual({ status: 'invalid' })
  })

  it('counts the strip down in whole seconds from the server’s own window, never below 0', () => {
    const ends = stripEndsAt(1_000_000)
    expect([secondsLeftOf(ends, 1_000_000), secondsLeftOf(ends, 1_000_001), secondsLeftOf(ends, 1_001_000), secondsLeftOf(ends, ends), secondsLeftOf(ends, ends + 5)]).toEqual([15, 15, 14, 0, 0])
  })
})

const row = (over: Partial<NoRRow>): NoRRow => ({
  card_id: 'c1', journal_day: '2026-10-21', occurred_at: '2026-10-21T10:42:00+03:30', direction: 'SHORT', symbol: 'XAUUSD',
  entry: '4394.12', net_minor: -600, cause: 'NO_STOP', typed: null, ...over,
})
const UNTYPED = row({})
const TYPED = row({ card_id: 'c2', occurred_at: '2026-10-21T11:05:00+03:30', cause: 'STOP_LATER_UNSEEN', typed: { risk_minor: 5_000, r_hundredths: -12, at: '2026-11-14T14:02:05+03:30' } })
const completion = (noR: readonly NoRRow[]): Completion => ({ account_id: 'acc', currency: 'USD', from: '2026-10-01', to: '2026-10-31', plays: [], no_r: [...noR] })
const wrap = (child: ReactNode, language: Language): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, child))
const section = (noR: readonly NoRRow[], language: Language = 'fa'): string => wrap(createElement(NoRSection, { completion: completion(noR) }), language)
const text = (markup: string): string => markup.replace(/<[^>]+>/g, '')
const rowOf = (markup: string, id: string): string => markup.match(new RegExp(`<li[^>]*data-no-r-row="${id}"[^>]*>([\\s\\S]*?)</li>`))?.[1] ?? ''

describe('the section, as drawn', () => {
  it('counts the trades with no R and those typed, and says each one’s cause in words', () => {
    const markup = section([UNTYPED, TYPED])
    expect(text(markup)).toContain('R نامعلوم: 2 · ریسک بعداً واردشده: 1')
    expect(text(rowOf(markup, 'c1'))).toContain('بدون استاپ')
    expect(text(rowOf(markup, 'c2'))).toContain('استاپ دیرتر — زمانش نامعلوم')
    expect(text(section([UNTYPED, TYPED], 'en'))).toContain('R unknown: 2 · risk typed afterwards: 1')
  })

  it('draws the money box on an untyped row — its label in the account’s money, «ثبت» a live submit, no autofill', () => {
    const untyped = rowOf(section([UNTYPED]), 'c1')
    expect(untyped).toContain('data-no-r-box')
    expect(text(untyped)).toContain('ریسک (USD)')
    // Enabled until a request starts (web-design-guidelines): a press with no amount says why inline, never a dead button.
    const button = untyped.match(/<button([^>]*)>ثبت<\/button>/)?.[1] ?? ''
    expect([button.includes('type="submit"'), button.includes('disabled')]).toEqual([true, false])
    const input = untyped.match(/<input([^>]*)\/>/)?.[1] ?? ''
    expect(['inputMode="decimal"', 'dir="ltr"', 'autoComplete="off"', 'name="risk-c1"'].map((one) => input.includes(one))).toEqual([true, true, true, true])
  })

  it('draws a typed row as its one line — the money, the R it gives, the moment — and no box', () => {
    const typed = rowOf(section([TYPED]), 'c2')
    expect(typed).not.toContain('data-no-r-box')
    expect(text(typed)).toContain('ریسک بعداً وارد شد: 50.00 USD · −0.12R · 14:02')
    expect(text(rowOf(section([TYPED], 'en'), 'c2'))).toContain('Risk typed afterwards: 50.00 USD · −0.12R · 14:02')
    for (const figure of ['50.00 USD', '−0.12R', '14:02']) expect(typed).toContain(`<bdi dir="ltr">${figure}</bdi>`) // BIDI-1, D-1157
  })

  it('the strip after a press says the risk saved, its money isolated left to right in the Farsi line (BIDI-1, D-1157)', () => {
    const strip = renderToStaticMarkup(createElement('p', null, fa.noR.strip('50.00 USD', 4)))
    expect(text(strip)).toBe('ریسک 50.00 USD ثبت شد · 4 ثانیه')
    expect(strip).toContain('<bdi dir="ltr">50.00 USD</bdi>')
  })

  it('says so when every closed trade of the range has an R, and draws no strip until a press', () => {
    const markup = section([])
    expect(text(markup)).toContain('همهٔ معامله‌های بستهٔ این بازه R از استاپ دارند.')
    expect(markup).not.toContain('data-typed-risk-strip')
  })
})
