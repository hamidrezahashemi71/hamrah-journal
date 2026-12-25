import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { ConditionVerdict } from '../../../shared/executor/cancel-conditions.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { CancelConditions } from './CancelConditions.tsx'
import { conditionText, kindText, priceWatchOf, warningText, watchText } from './conditionText.ts'
import { conditionsOf, draftOfOrder, draftProblems, NO_CONDITIONS, sameConditions } from './conditions.ts'
import { statusText } from './gateText.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'

/**
 * **His cancel conditions on the client** (UX-10C, D-1016; no DOM layer here, D-034): what the dialog asks the server,
 * what it cannot ask yet, every row and the card's lines in words — figures Latin, the broker's clock named — and the
 * price never drawn where it is not offered (the simulator, scope-warden). Red-proof, this file alone: the block
 * drawing the price box whatever `priceOffered` says — the SIM test red.
 */
const NOON = Date.UTC(2026, 10, 17, 12, 0, 0) / 1000
const gold = (scaled: number): string => formatScaled(scaled, 100) // gold at two decimals, by the app's one price formatter
const ORDER: ExecutorOrder = {
  id: 'k3f9x2ab', account_id: 'a', plan_card_id: 'p', login: 96_440, status: 'PLACED', refusal: null, retcode: null, risk_minor: 5_200,
  expires_broker: '2026-11-17T12:52:00', order_ticket: 'ORDER:1', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null,
  cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null, last_ack_n: 1,
  created_at: '2026-11-17T08:52:00.000Z', updated_at: '2026-11-17T08:52:01.000Z',
}
const beat = (version: string, age_ms = 2_000) => ({ login: 96_440, mode: 'LIVE' as const, enabled: true, trade_allowed: true, magic: 26_102_201, version, age_ms })

describe('what the dialog asks', () => {
  it('nothing touched is today’s rule and no price — the body of the press he always made', () => {
    expect(conditionsOf(NO_CONDITIONS)).toEqual({})
    expect(conditionsOf({ ...NO_CONDITIONS, minutes: ' 30 ' })).toEqual({ minutes: '30' })
    expect(conditionsOf({ ...NO_CONDITIONS, mode: 'until', minutes: '30', until: '12:45' })).toEqual({ until: '12:45' })
    expect(conditionsOf({ ...NO_CONDITIONS, price: '4160.5' })).toEqual({ cancel_price: '4160.5' })
  })

  it('a box that cannot be asked yet is its own error, never a refusal', () => {
    expect(draftProblems({ ...NO_CONDITIONS, minutes: '2.5' }, 100)).toEqual([{ field: 'minutes' }])
    expect(draftProblems({ ...NO_CONDITIONS, mode: 'until', until: '25:00' }, 100)).toEqual([{ field: 'until' }])
    expect(draftProblems({ ...NO_CONDITIONS, price: '4160.505' }, 100)).toEqual([{ field: 'price', decimals: 2 }])
    expect(draftProblems({ ...NO_CONDITIONS, price: '4160.500' }, 100)).toEqual([]) // the server writes it at the symbol's digits (D-1212)
    expect(draftProblems({ ...NO_CONDITIONS, price: '0.00' }, 100)).toEqual([{ field: 'price', decimals: 2 }])
    expect(draftProblems({ ...NO_CONDITIONS, price: '4160.5' }, null)).toEqual([{ field: 'price', decimals: 0 }])
    expect(draftProblems({ ...NO_CONDITIONS, price: '4160.5', minutes: '30' }, 100)).toEqual([])
  })
})

describe('a change of a live order’s conditions', () => {
  // Red-proofs, this file alone: the level compared as typed; a level that does not read taken for the order's own.
  const order = draftOfOrder({ expires_broker: '2026-11-17T12:52:00', cancel_price: '4160.50' })
  const same = (over: Partial<typeof order>, scale: number | null = 100): boolean => sameConditions({ ...order, ...over }, order, scale)

  it('the same price written another way is no change — nothing to cancel and send again', () => {
    for (const price of ['4160.50', '4160.5', '4160.500', ' 4160.5 ']) expect(same({ price }), price).toBe(true)
    const whole = draftOfOrder({ expires_broker: '2026-11-17T12:52:00', cancel_price: '4160.00' })
    expect(sameConditions({ ...whole, price: '4160' }, whole, 100)).toBe(true)
  })

  it('another price, none, or another time is a change', () => {
    for (const price of ['4160.51', '4160.05', '']) expect(same({ price }), price).toBe(false)
    expect(same({ until: '12:53' })).toBe(false)
    expect(same({ mode: 'minutes', minutes: '30' })).toBe(false)
    expect(sameConditions({ ...order, price: '4160.50' }, { ...order, price: '' }, 100), 'a level where the order has none').toBe(false)
  })

  it('a level that does not read, or no scale to read it at, is compared as typed', () => {
    expect(sameConditions({ ...order, price: '4160.505' }, { ...order, price: 'x' }, 100)).toBe(false)
    expect(same({ price: '4160.505' })).toBe(false)
    expect(same({ price: '4160.5' }, null)).toBe(false)
    expect(same({}, null)).toBe(true)
  })
})

describe('the rows, in words', () => {
  it('the time — on the broker’s clock, never moved to tomorrow', () => {
    expect(conditionText({ key: 'time-ok', expires_broker_unix: NOON + 45 * 60, minutes: 45 }, fa, gold)).toBe('✓ لغو در ساعت 12:45 بروکر (45 دقیقه) — اگر زودتر پر نشود')
    expect(conditionText({ key: 'time-before-now', clock: '11:30' }, fa, gold)).toBe('✖ ساعت 11:30 گذشته — به فردا برده نمی‌شود')
    expect(conditionText({ key: 'time-too-soon', min_minutes: 5 }, en, gold)).toBe('✖ At least 5 minutes from now')
    expect(conditionText({ key: 'time-after-day', day_end_broker_unix: NOON + 705 * 60 }, fa, gold)).toBe('✖ دیرتر از پایان روز معاملاتی، ساعت 23:45 بروکر')
  })

  it('what the life runs into — a ⚠ line each, the windows on the broker’s clock, his hours on his own (UX-11A2 item 6)', () => {
    const nfp = { from_broker_unix: NOON + 195 * 60, to_broker_unix: NOON + 225 * 60, names: ['Nonfarm Payrolls'] }
    const cpi = { from_broker_unix: NOON + 315 * 60, to_broker_unix: NOON + 345 * 60, names: ['CPI m/m', 'Core CPI m/m'] }
    expect(warningText({ key: 'life-news', windows: [nfp] }, fa)).toBe('⚠ تا آن زمان از پنجرهٔ خبر مهم می‌گذرد: 15:15–15:45 بروکر (Nonfarm Payrolls)')
    expect(warningText({ key: 'life-news', windows: [nfp, cpi] }, en)).toBe('⚠ Still waiting through a high-impact news window: 15:15–15:45 broker time (Nonfarm Payrolls) · 17:15–17:45 broker time (CPI m/m, Core CPI m/m)')
    expect(warningText({ key: 'life-hours', to_minute: 17 * 60 }, fa)).toBe('⚠ پس از پایان ساعت‌های مجاز شما، 17:00، هم منتظر می‌ماند')
    expect(warningText({ key: 'life-hours', to_minute: 2 * 60 + 5 }, en)).toBe('⚠ Still waiting after your allowed hours end, at 02:05')
  })

  it('the price — its side as the EA compares it, and why it is refused', () => {
    expect(conditionText({ key: 'price-ok', when: 'GE', level_scaled: 416_000 }, fa, gold)).toBe('✓ لغو اگر Bid ≥ 4160.00 — اگر زودتر پر نشود؛ متاتریدر باید باز باشد')
    expect(conditionText({ key: 'price-ea-old', version: '1.01' }, fa, gold)).toBe('✖ اجراکنندهٔ 1.01 قیمت را زیر نظر ندارد — نسخهٔ 1.02 لازم است')
    expect(conditionText({ key: 'price-ea-old', version: null }, en, gold)).toBe('✖ The executor cannot watch a price — version 1.02 is needed')
    // §130 Q1 (his ruling, 2026-11-20): one sentence for both refusals — the level is on the entry's side either way.
    expect(conditionText({ key: 'price-dead', level_scaled: 415_200 }, en, gold)).toBe('✖ This level is on the entry’s side — either the order never fills or the condition never cancels')
    expect(conditionText({ key: 'price-beyond', level_scaled: 414_900 }, en, gold)).toBe('✖ This level is on the entry’s side — either the order never fills or the condition never cancels')
    expect(conditionText({ key: 'price-beyond', level_scaled: 414_900 }, fa, gold)).toBe('✖ این سطح سمت ورود است — یا سفارش هرگز پر نمی‌شود یا شرط هرگز لغو نمی‌کند')
  })

  it('how the time is kept, each of its four ways said plainly — only the broker’s own works with everything closed', () => {
    expect(kindText('SPECIFIED', fa)).toBe('لغو زمانی با خود بروکر — حتی با متاتریدر بسته')
    expect(kindText('DAY', fa)).toBe('لغو زمانی با اجراکننده وقتی متاتریدر باز است؛ اگر بسته باشد، بروکر در پایان روز معاملاتی برمی‌دارد')
    expect(kindText('GTC', fa)).toBe('لغو زمانی فقط با اجراکننده — متاتریدر باید باز بماند؛ بروکر برنمی‌دارد')
    expect(kindText(null, fa)).toBe('نوع لغو زمانی نامعلوم — اجراکنندهٔ 1.02 آن را می‌گوید')
    expect(new Set([kindText('SPECIFIED', en), kindText('DAY', en), kindText('GTC', en), kindText(null, en)]).size).toBe(4)
  })
})

describe('the card', () => {
  it('a live order says its price cancel; a price removal says its cause and moment, before any cancel', () => {
    const priced = { ...ORDER, cancel_price: '4160.00', cancel_when: 'GE' as const }
    expect(statusText(priced, fa)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو اگر Bid ≥ 4160.00')
    expect(statusText({ ...priced, status: 'REMOVED', ended_broker: '2026-11-17T12:31:07', ended_cause: 'PRICE' }, fa)).toBe('برداشته شد: Bid به 4160.00 رسید · 12:31 بروکر')
    expect(statusText({ ...priced, status: 'REMOVED', ended_broker: '2026-11-17T12:31:07', ended_cause: 'PRICE', cancel_id: 'c0ffee01', cancel_reason: 'OWNER' }, en))
      .toBe('Removed: the Bid reached 4160.00 · 12:31 broker time')
  })

  it('an expiry, a fill and a refusal keep their broker moment; a row from before 0074 reads as it did', () => {
    expect(statusText({ ...ORDER, status: 'EXPIRED', ended_broker: '2026-11-17T12:52:00' }, fa)).toBe('منقضی شد · 12:52 بروکر')
    expect(statusText({ ...ORDER, status: 'FILLED', ended_broker: '2026-11-17T12:40:11' }, en)).toBe('Filled · 12:40 broker time')
    expect(statusText({ ...ORDER, status: 'EXPIRED' }, fa)).toBe('منقضی شد')
  })

  it('a placed order with a price says ✖ when no EA of 1.02 or later is running to watch it (M3)', () => {
    const priced = { ...ORDER, cancel_price: '4160.00', cancel_when: 'GE' as const }
    expect(priceWatchOf(priced, beat('1.02'))).toBeNull()
    expect(priceWatchOf(priced, beat('1.10'))).toBeNull()
    expect(priceWatchOf(priced, beat('1.01'))).toEqual({ state: 'old', version: '1.01' })
    expect(priceWatchOf(priced, beat('1.02', 31_000))).toEqual({ state: 'off' })
    expect(priceWatchOf(priced, null)).toEqual({ state: 'off' })
    expect(priceWatchOf(ORDER, beat('1.01'))).toBeNull() // no price: nothing to watch
    expect(priceWatchOf({ ...priced, status: 'FILLED' }, null)).toBeNull()
    expect(watchText({ state: 'old', version: '1.01' }, fa)).toBe('✖ قیمت لغو زیر نظر نیست — اجراکنندهٔ 1.01')
    expect(watchText({ state: 'off' }, fa)).toBe('✖ قیمت لغو زیر نظر نیست — اجراکننده روشن نیست')
  })
})

describe('the block in the dialog', () => {
  const verdict: ConditionVerdict = {
    rows: [
      { condition: 'time', pass: true, reason: { key: 'time-ok', expires_broker_unix: NOON + 3600, minutes: 60 } },
      { condition: 'kind', pass: true, reason: { key: 'kind', kind: 'SPECIFIED' } },
    ],
    sendable: true, expiry_unix: NOON + 3600, cancel: null, expiry_kind: 'SPECIFIED', warnings: [],
  }
  const block = (priceOffered: boolean, judged: ConditionVerdict = verdict): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(CancelConditions, { draft: NO_CONDITIONS, onChange: () => undefined, verdict: judged, priceScale: 100, priceOffered })))

  it('untouched, the minutes box shows today’s rule, its rows below it', () => {
    const markup = block(true)
    expect(markup).toContain('data-executor-minutes')
    expect(markup).toMatch(/data-executor-minutes[^>]*value="60"|value="60"[^>]*data-executor-minutes/)
    expect(markup).toContain('data-send-condition="time"')
    expect(markup).toContain('data-send-condition="kind"')
  })

  it('the price box is drawn where it is offered, and nowhere else (the simulator)', () => {
    expect(block(true)).toContain('data-executor-cancel-price')
    expect(block(false)).not.toContain('data-executor-cancel-price')
  })

  it('a warning is a ⚠ line under the rows — none while there is nothing to say (UX-11A2 item 6)', () => {
    expect(block(true)).not.toContain('data-send-warning')
    const markup = block(true, { ...verdict, warnings: [{ key: 'life-hours', to_minute: 17 * 60 }] })
    expect(markup).toContain('data-send-warning="life-hours"')
    expect(markup).toContain('⚠ Still waiting after your allowed hours end, at 17:00')
    expect(markup.indexOf('data-send-condition="kind"')).toBeLessThan(markup.indexOf('data-send-warning'))
  })
})
