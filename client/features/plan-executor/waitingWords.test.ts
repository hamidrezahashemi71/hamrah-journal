import { createElement, Fragment, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { PlanGateAnswer } from '../../../shared/executor/plan-gates.ts'
import type { GateReason } from '../../../shared/executor/send-gates.ts'
import { formatMinor } from '../../../shared/money.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { gateText } from './gateText.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'
import { PlanGateRows } from './PlanGateRows.tsx'

/**
 * **What MetaTrader holds waiting, in words** (RISK-FRAME-1 session 2, D-1209; FARSI §178 rows 10–20, APPROVED 2026-12-17
 * 22:35) — static markup (D-034): S4's symbol row, S5's orders, the read's unknowns and S10's three rows in both languages,
 * each figure isolated left to right; and the plan form's «فقط پوزیشن‌ها …» once under its rows, only where S4 or S5
 * counted positions only.
 * Figures are test numbers (C14); 2026-12-16's are the plan's §1.4.
 */
const money = (minor: number): string => `${formatMinor(minor)} USD`
const text = (node: ReactNode): string => renderToStaticMarkup(createElement(Fragment, null, node)).replace(/<[^>]+>/g, '')
const said = (reason: GateReason, words: typeof en): string => text(gateText(reason, words, money, (mood) => mood))

describe('the rows of what is waiting', () => {
  it('S4’s symbol row (row 10)', () => {
    const low: GateReason = { key: 'symbol-low', symbol: 'XAUUSD', room_minor: 6_781, risk_minor: 10_334 }
    expect(said(low, en)).toBe('✖ XAUUSD’s room today 67.81 USD, below the plan’s risk 103.34 USD')
    expect(said(low, fa)).toBe('✖ جای امروزِ XAUUSD 67.81 USD، کمتر از ریسک پلن 103.34 USD')
  })

  it('S5 with the orders waiting (row 11): one order, two orders — the English plural, the Farsi none', () => {
    const one: GateReason = { key: 'pending-low', n: 1, sum_minor: 10_947, risk_minor: 10_965, limit_minor: 19_496 }
    expect(said(one, en)).toBe('✖ Open risk with 1 pending order: 109.47 USD + this plan 109.65 USD above the limit 194.96 USD')
    expect(said(one, fa)).toBe('✖ ریسک باز با 1 سفارش معلق: 109.47 USD + این پلن 109.65 USD بیشتر از سقف 194.96 USD')
    expect(said({ ...one, n: 2 }, en)).toContain('with 2 pending orders:')
  })

  it('the read’s unknowns (rows 12–16), a ticket said as MetaTrader shows it', () => {
    expect(said({ key: 'pending-unread' }, fa)).toBe('✖ نامعلوم — سفارش‌های معلق از متاتریدر خوانده نشد')
    expect(said({ key: 'pending-unread' }, en)).toBe('✖ Unknown — the pending orders were not read from MetaTrader')
    expect(said({ key: 'pending-no-stop', ticket: 'ORDER:375371967' }, fa)).toBe('✖ نامعلوم — سفارش معلق 375371967 حد ضرر ندارد')
    expect(said({ key: 'pending-no-stop', ticket: 'ORDER:375371967' }, en)).toBe('✖ Unknown — pending order 375371967 has no stop')
    expect(said({ key: 'pending-unpriced', symbol: 'US30' }, fa)).toBe('✖ نامعلوم — نماد US30 اینجا تعریف قیمت ندارد')
    expect(said({ key: 'pending-scale', ticket: 'ORDER:375371967', symbol: 'XAUUSD' }, fa)).toBe('✖ نامعلوم — مقیاس قیمت سفارش 375371967 با تعریف XAUUSD یکی نیست')
    expect(said({ key: 'pending-scale', ticket: 'ORDER:375371967', symbol: 'XAUUSD' }, en)).toBe('✖ Unknown — order 375371967’s price scale differs from XAUUSD’s definition')
    expect(said({ key: 'positions-moved' }, fa)).toBe('✖ نامعلوم — پوزیشنی پس از آخرین خواندن نگهبان باز شده؛ چند ثانیهٔ دیگر دوباره باز کنید')
  })

  it('isolates every figure left to right', () => {
    const html = renderToStaticMarkup(createElement(Fragment, null, gateText({ key: 'symbol-low', symbol: 'XAUUSD', room_minor: 0, risk_minor: 10_334 }, fa, money, (mood) => mood)))
    expect(html.match(/<bdi dir="ltr">/g)).toHaveLength(3)
  })
})

describe('S10 — one leg at a time until break-even (rows 18–20)', () => {
  it('names the side and the symbol; a leg or an order by its MetaTrader number, another plan’s send by its comment', () => {
    expect(said({ key: 'stack-ok', side: 'LONG', symbol: 'XAUUSD' }, fa)).toBe('✓ پله یا سفارش خرید XAUUSD پیش از سربه‌سر نیست')
    expect(said({ key: 'stack-ok', side: 'LONG', symbol: 'XAUUSD' }, en)).toBe('✓ No buy XAUUSD leg or order before break-even')
    const leg: GateReason = { key: 'leg-before-be', side: 'LONG', symbol: 'XAUUSD', ticket: 'POSITION:415203304' }
    expect(said(leg, fa)).toBe('✖ پلهٔ خرید XAUUSD (415203304) هنوز سربه‌سر نشده')
    expect(said(leg, en)).toBe('✖ Buy XAUUSD leg 415203304 is not at break-even')
    const sent: GateReason = { key: 'order-live', side: 'LONG', symbol: 'US500', ticket: 'H#n7je2abc' }
    expect(said(sent, fa)).toBe('✖ سفارش خرید US500 زنده است (H#n7je2abc) — تا سربه‌سر، یک پله')
    expect(said(sent, en)).toBe('✖ A buy US500 order is live (H#n7je2abc) — one leg at a time until break-even')
    expect(said({ key: 'order-live', side: 'SHORT', symbol: 'XAUUSD', ticket: 'ORDER:600000001' }, fa)).toBe('✖ سفارش فروش XAUUSD زنده است (600000001) — تا سربه‌سر، یک پله')
  })

  it('isolates the symbol and the ticket left to right', () => {
    const html = renderToStaticMarkup(createElement(Fragment, null, gateText({ key: 'leg-before-be', side: 'SHORT', symbol: 'XAUUSD', ticket: 'POSITION:415203304' }, fa, money, (mood) => mood)))
    expect([...html.matchAll(/<bdi dir="ltr">([^<]*)<\/bdi>/g)].map(([, figure]) => figure)).toEqual(['XAUUSD', '415203304'])
  })
})

describe('the plan form’s «فقط پوزیشن‌ها …» (row 17)', () => {
  const answer = (positionsOnly: boolean, s4: GateReason = { key: 'budget-unset' }): PlanGateAnswer => ({
    rows: [
      { gate: 'S1', pass: true, reason: { key: 'complete' } },
      { gate: 'S2', pass: true, reason: { key: 'rr-unset', rr_hundredths: 200 } },
      { gate: 'S3', pass: true, reason: { key: 'risk-unset', risk_minor: 5_200 } },
      { gate: 'S4', pass: s4.key === 'budget-unset', reason: s4 },
      { gate: 'S5', pass: true, reason: { key: 'prop-ok' } },
      { gate: 'S6', pass: true, reason: { key: 'day-ok' } },
    ],
    risk_minor: 5_200, lots_at_cap_hundredths: null, setup_outside: false, positions_only: positionsOnly,
  })
  const html = (value: PlanGateAnswer, language: Language = 'fa'): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(PlanGateRows, { answer: value, currency: 'USD' }) as ReactElement))

  it('is said once under the rows where S4 or S5 counted positions only, in both languages', () => {
    expect(html(answer(true)).match(/data-plan-gates-positions-only/g)).toHaveLength(1)
    expect(html(answer(true))).toContain('فقط پوزیشن‌ها — هنگام ارسال سفارش‌های معلق هم شمرده می‌شوند')
    expect(html(answer(true), 'en')).toContain('Positions only — the send also counts pending orders')
    expect(html(answer(true, { key: 'symbol-low', symbol: 'XAUUSD', room_minor: 0, risk_minor: 5_200 }))).toMatch(/data-plan-gate="S4"[\s\S]*data-plan-gates-positions-only/)
  })

  it('is not said where no clause counts orders, nor when the guard is not reading the account', () => {
    const NO_FACTS: GateReason = { key: 'no-facts' }
    expect(html(answer(false))).not.toContain('data-plan-gates-positions-only')
    const unjudged = { ...answer(true), rows: answer(true).rows.map((row, i) => (i < 2 ? row : { ...row, pass: false, reason: NO_FACTS })) }
    expect(html(unjudged)).not.toContain('data-plan-gates-positions-only')
    expect(html(unjudged)).toContain('data-plan-gates-unjudged')
  })
})
