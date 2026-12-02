import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayEndButton, StopConsequences, StopPresses } from './DayEndButton.tsx'

/**
 * **The day's stop, drawn** (PAUSE-1 §2.7, D-1123) — static markup (D-034). The square named «پایان روز» with «اول می‌پرسد»;
 * its dialog says what ending does before why — the orders E-6 removes (the server's count), what is never touched, no more
 * sends, that it cannot be undone today (Q1 = B), and that a pause ends with it; «پایان روز» is the danger press, shut until a
 * reason is chosen. An ended day says why — and nothing takes it back.
 *
 * Red-proofs, each against this file alone: the count left out of the orders' line; the paused line said on a day not paused;
 * the confirm a primary press; «برگرداندن» drawn on an ended day.
 */
const fa = (node: ReactNode): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, node))
const en = (node: ReactNode): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, node))
const ACCOUNT = '00000000-0000-4000-8000-000000000002'

describe('the square', () => {
  it('is named «پایان روز», says it asks first, and opens a dialog', () => {
    const html = fa(createElement(DayEndButton, { accountId: ACCOUNT, ended: null, liveOrders: 2, paused: false }))
    expect(html).toMatch(/<button(?=[^>]*data-day-end="true")(?=[^>]*aria-label="پایان روز")(?=[^>]*data-icon="stop")(?=[^>]*aria-haspopup="dialog")[^>]*>/)
  })

  it('on an ended day says why, and offers nothing to take it back', () => {
    const html = fa(createElement(DayEndButton, { accountId: ACCOUNT, ended: { ended_by: 'TWO_TRADES', at: '2026-12-02T12:00:00.000Z', note: null }, liveOrders: 0, paused: false }))
    expect(html).toMatch(/data-day-ended="TWO_TRADES"[^>]*>روز تمام شد — دو معامله</)
    expect(html).not.toContain('<button')
    expect(html).not.toContain('برگرداندن')
  })
})

describe('what ending does', () => {
  it('names the orders the journal removes, by the server’s count', () => {
    expect(fa(createElement(StopConsequences, { liveOrders: 2, paused: false }))).toContain('<li data-day-end-orders="2">ژورنال 2 سفارش معلق خودش را در چند ثانیه از متاتریدر برمی‌دارد.</li>')
    expect(en(createElement(StopConsequences, { liveOrders: 0, paused: false }))).toContain('<li data-day-end-orders="0">The journal has no pending order in MetaTrader now.</li>')
  })

  it('says what is never touched, that nothing is sent, and that it cannot be undone today — in that order', () => {
    const lines = [...en(createElement(StopConsequences, { liveOrders: 1, paused: false })).matchAll(/<li[^>]*>([^<]*)<\/li>/g)].map((match) => match[1])
    expect(lines).toEqual([
      'The journal removes its 1 pending orders from MetaTrader within a few seconds.',
      'Open positions and orders you placed by hand are not touched.',
      'No plan can be sent for the rest of the trading day.',
      'This cannot be undone today.',
    ])
  })

  it('says the pause ends with it — only while paused', () => {
    expect(fa(createElement(StopConsequences, { liveOrders: 0, paused: true }))).toContain('<li data-day-end-paused="true">مکث هم با آن تمام می‌شود.</li>')
    expect(fa(createElement(StopConsequences, { liveOrders: 0, paused: false }))).not.toContain('data-day-end-paused')
  })
})

describe('the presses', () => {
  it('«پایان روز» is the danger press, shut until a reason is chosen', () => {
    const shut = fa(createElement(StopPresses, { ready: false, cancel: 'انصراف', onCancel: () => undefined, onSave: () => undefined }))
    expect(shut).toMatch(/<button(?=[^>]*class="[^"]*_danger_)(?=[^>]*disabled="")(?=[^>]*data-day-end-save="true")[^>]*>پایان روز</)
    const ready = fa(createElement(StopPresses, { ready: true, cancel: 'انصراف', onCancel: () => undefined, onSave: () => undefined }))
    expect(ready).toMatch(/<button(?=[^>]*class="[^"]*_danger_)(?=[^>]*data-day-end-save="true")[^>]*>پایان روز</)
    expect(ready).not.toMatch(/<button(?=[^>]*disabled="")(?=[^>]*data-day-end-save)/)
  })
})
