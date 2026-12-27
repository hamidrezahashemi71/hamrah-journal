import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { formatScaled } from '../../../shared/price.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { conditionText } from './conditionText.ts'
import { draftOfOrder } from './conditions.ts'
import { ExecutorLine } from './ExecutorLine.tsx'
import { sendLine } from './gateText.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'
import { PlanExecutorContext, type PlanExecutorView } from './PlanExecutorContext.tsx'

/**
 * **A live order's line, and the change of its conditions** (UX-11 items 7 and 11, D-1035, D-1036; static markup, D-034).
 * The line that says how the time is kept is the press that opens the change — on a placed order with no cancel written,
 * while the account's switch is on; no «لغو سفارش» of its own any more (the primary's). The dialog opens on the order's
 * own conditions; a cancel a change made is named so in the send list, read from the later order's `replaces`.
 * Red-proofed against this file alone: the line drawn as a press on an order being cancelled.
 */
const PLAN = { id: '11111111-1111-4111-8111-000000000001', symbol: 'XAUUSD' } as unknown as Card
const PLACED: ExecutorOrder = {
  id: 'k3f9x2ab', account_id: 'a', plan_card_id: PLAN.id, login: 96_440, status: 'PLACED', refusal: null, retcode: null, risk_minor: 5_200,
  expires_broker: '2026-11-19T13:00:00', order_ticket: 'ORDER:1', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null,
  cancel_at: null, cancel_price: '4160.00', cancel_when: 'GE', expiry_kind: 'SPECIFIED', ended_broker: null, ended_cause: null,
  expires_at: '2026-11-19T11:00:00.000Z', replaces: null, last_ack_n: 1, created_at: '2026-11-19T09:00:00.000Z', updated_at: '2026-11-19T09:00:01.000Z',
}
const view = (orders: readonly ExecutorOrder[], enabled = true): PlanExecutorView => ({
  accountId: 'a', enabled, currency: 'USD', ordersOf: () => orders, readAt: Date.now(), sweepOf: () => null, handHoldOf: () => null, changed: () => undefined, replacing: new Set<string>(), setReplacing: () => undefined,
})
const line = (orders: readonly ExecutorOrder[], enabled = true): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' },
  createElement(PlanExecutorContext.Provider, { value: view(orders, enabled) }, createElement(ExecutorLine, { plan: PLAN, end: { closure: null, recorded: false, touchedLevel: null } }))))

describe('the line under a placed order', () => {
  it('how its time is kept is the press that changes its conditions — its own words, named in full', () => {
    const markup = line([PLACED])
    expect(markup).toContain('data-executor-edit')
    expect(markup).toContain(`aria-label="${fa.edit.open}: ${fa.conditions.kind.SPECIFIED}"`)
    expect(markup).not.toContain('data-executor-cancel') // «لغو سفارش» is the card's primary now (item 7)
  })

  it('a quiet line, no press: while a cancel is written, while it is only sent, or with the switch off', () => {
    for (const markup of [line([{ ...PLACED, cancel_id: 'c0ffee01', cancel_reason: 'OWNER' }]), line([{ ...PLACED, status: 'SENT' }]), line([PLACED], false)]) {
      expect(markup).toContain('data-executor-kind')
      expect(markup).not.toContain('data-executor-edit')
    }
  })
})

describe('a two-target send: a line a half, by the orders’ own `part` (PLAN-PARTS-2, D-1239)', () => {
  const ONE: ExecutorOrder = { ...PLACED, id: 'half0001', part: 1 }
  const TWO: ExecutorOrder = { ...PLACED, id: 'half0002', order_ticket: 'ORDER:2', part: 2, part_of: ONE.id }
  const REFUSED: ExecutorOrder = { ...TWO, status: 'REFUSED', refusal: 'MAX_PENDINGS', order_ticket: null, expiry_kind: null }
  const texts = (markup: string): string[] => markup.split('</p>').map((one) => one.replaceAll(/<[^>]+>/g, '')).filter((one) => one !== '')

  it('both waiting: half 1 then half 2, their time said once, and no press that changes the conditions — what to do instead', () => {
    const markup = line([TWO, ONE])
    expect(texts(markup).slice(0, 2)).toEqual([expect.stringMatching(/^نیمهٔ اول: در انتظار/), expect.stringMatching(/^نیمهٔ دوم: در انتظار/)])
    expect(markup.match(/data-executor-kind/g)).toHaveLength(1)
    expect(markup).not.toContain('data-executor-edit')
    expect(texts(markup)).toContain('برای تغییر شرط‌ها، سفارش را لغو و دوباره ارسال کنید.')
    expect(markup, 'two halves are not two sends').not.toContain('data-executor-two')
    expect(markup, 'and neither is an earlier send').not.toContain('data-executor-sends')
  })

  it('one refused beside a live one: which, and why, in the refusal’s ink — whichever half it is', () => {
    const markup = line([REFUSED, ONE])
    expect(texts(markup).slice(0, 2)).toEqual([expect.stringMatching(/^نیمهٔ اول: در انتظار/), `نیمهٔ دوم: ${fa.status.REFUSED(fa.refusals.MAX_PENDINGS)}`])
    expect(markup).toMatch(/<p class="[^"]*missing[^"]*" data-executor-status="REFUSED" data-executor-part="2"/)
    expect(markup.match(/missing/g)).toHaveLength(1)
    expect(markup, 'the live half’s time is still said').toContain('data-executor-kind="SPECIFIED"')
    const other = line([TWO, { ...ONE, status: 'UNSENT', order_ticket: null }])
    expect(other).toMatch(/missing[^"]*" data-executor-status="UNSENT" data-executor-part="1"/)
  })

  it('is told from the orders, never from the plan: a plan given a second target after a one-order send keeps its one line and its press', () => {
    const plan = { ...PLAN, target2_price_scaled: 418_000, part1_lots_hundredths: 3 } as unknown as Card
    const markup = renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(PlanExecutorContext.Provider, { value: view([PLACED]) }, createElement(ExecutorLine, { plan, end: { closure: null, recorded: false, touchedLevel: null } }))))
    expect(markup).toContain('data-executor-edit')
    expect(markup).not.toContain('نیمهٔ')
    expect(markup).toBe(line([PLACED]))
  })

  it('sent again: the earlier pair is listed under it, a line a half', () => {
    const gone = [{ ...TWO, status: 'EXPIRED' as const }, { ...ONE, status: 'EXPIRED' as const }]
    const markup = line([{ ...TWO, id: 'half0004', part_of: 'half0003' }, { ...ONE, id: 'half0003' }, ...gone])
    expect(markup.match(/data-executor-send="EXPIRED"/g)).toHaveLength(2)
    expect(markup).toContain('· نیمهٔ دوم: منقضی شد')
    expect(markup.match(/data-executor-part/g)).toHaveLength(2)
  })
})

describe('the change', () => {
  it('opens on the order’s own end and level', () => {
    expect(draftOfOrder(PLACED)).toEqual({ mode: 'until', minutes: null, until: '13:00', price: '4160.00' })
    expect(draftOfOrder({ ...PLACED, cancel_price: null })).toEqual({ mode: 'until', minutes: null, until: '13:00', price: '' })
  })

  it('a cancel a change made reads «تغییر شرط‌ها» in the send list; his own press stays «به دستور شما»', () => {
    const cancelled = { ...PLACED, status: 'REMOVED' as const, cancel_id: 'c0ffee01', cancel_reason: 'OWNER' as const, cancel_at: '2026-11-19T09:20:00.000Z', ended_broker: '2026-11-19T12:20:03' }
    expect(sendLine(cancelled, fa, true)).toContain('تغییر شرط‌ها')
    expect(sendLine(cancelled, fa)).toContain('به دستور شما')
    expect(sendLine(cancelled, en, true)).toContain('conditions changed')
  })

  it('the Bid crossed his level since the press: refused in words', () => {
    expect(conditionText({ key: 'price-side-moved', level_scaled: 416_000 }, fa, (scaled) => formatScaled(scaled, 100))).toBe('✖ Bid از زمان فشار شما از 4160.00 گذشته — همین سطح از سمت دیگر لغو می‌کرد')
  })
})
