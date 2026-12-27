import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import type { PlanHandHold } from '../../../shared/schemas/plan-hand-hold.ts'
import type { ScenarioMember } from '../../../shared/schemas/scenario.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { ScenariosContext } from '../scenarios/scenarios.ts'
import { ExecutorLine } from './ExecutorLine.tsx'
import { brokerNowOfOrder, type PlanEnd } from './ExtendPress.tsx'
import fa from './locale/fa.ts'
import { PlanExecutorContext } from './PlanExecutorContext.tsx'

/**
 * **«تمدید…» on an expired order's line** (SCAN-2, D-1268; static markup, D-034) — offered by the server's own rule, only with the
 * account's switch on. Its box and the send dialog that follows are the browser's to show (session 5's journey).
 */
const PLAN = { id: '11111111-1111-4111-8111-000000000001', symbol: 'XAUUSD', deleted_at: null, mt5_ticket: null, missed_at: null, structural_cancel_price_scaled: 414_500, plan_expiry_broker_minute: 710 } as unknown as Card
const EXPIRED: ExecutorOrder = {
  id: 'k3f9x2ab', account_id: 'a', plan_card_id: PLAN.id, login: 96_440, status: 'EXPIRED', refusal: null, retcode: null, risk_minor: 5_200,
  expires_broker: '2026-10-12T11:50:00', order_ticket: 'ORDER:1', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null,
  part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED',
  ended_broker: '2026-10-12T11:50:00', ended_cause: null, expires_at: '2026-10-12T08:50:00.000Z', replaces: null, last_ack_n: 2,
  created_at: '2026-10-12T08:05:00.000Z', updated_at: '2026-10-12T08:50:01.000Z',
}
const END: PlanEnd = { closure: 'EXPIRED', recorded: false, touchedLevel: null }
const html = (element: ReactElement, orders: readonly ExecutorOrder[], enabled: boolean, hold: PlanHandHold | null = null): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' },
  createElement(PlanExecutorContext.Provider, { value: {
    accountId: 'a', enabled, currency: 'USD', ordersOf: () => orders, readAt: Date.now(), sweepOf: () => null, handHoldOf: () => hold, changed: () => undefined, replacing: new Set<string>(), setReplacing: () => undefined,
  } }, element)))
const line = (end: PlanEnd = END, orders: readonly ExecutorOrder[] = [EXPIRED], enabled = true): string => html(createElement(ExecutorLine, { plan: PLAN, end }), orders, enabled)

beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-10-12T09:00:00.000Z') }) })
afterEach(() => { vi.useRealTimers() })

it('says a day with no time left in his own words (§189 D7)', () => {
  expect(fa.extend.noRoom).toBe('از روز بروکر دیگر زمانی برای سفارش نمانده است.')
})

describe('«تمدید…» on the order’s line', () => {
  it('is offered on a plan its order’s time ended, closed or still open', () => {
    expect(line()).toContain('data-executor-extend')
    expect(line()).toContain(fa.extend.press)
    expect(line({ ...END, closure: null })).toContain('data-executor-extend')
  })

  it('not with the account’s switch off', () => {
    expect(line(END, [EXPIRED], false)).not.toContain('data-executor-extend')
  })

  it('nor after its structural cancel’s touch, a trade recorded from it, the broker’s closure, a live order, or on another day', () => {
    for (const markup of [
      line({ ...END, touchedLevel: 414_500 }), line({ ...END, recorded: true }), line({ ...END, closure: 'BROKER' }),
      line(END, [{ ...EXPIRED, status: 'PLACED' }]), line(END, [{ ...EXPIRED, status: 'REMOVED' }]),
    ]) expect(markup).not.toContain('data-executor-extend')
    vi.setSystemTime(new Date('2026-10-12T21:00:01.000Z')) // 00:00:01 on the broker's clock, the day after
    expect(line()).not.toContain('data-executor-extend')
  })

  it('nor while «دستی گذاشتم» stands; released, it is', () => {
    const at = '2026-10-12T08:52:00.000Z'
    const hold: PlanHandHold = { card_id: PLAN.id, account_id: '11111111-1111-4111-8111-00000000000a', held_at: at, released_at: null }
    const element = createElement(ExecutorLine, { plan: PLAN, end: END })
    expect(html(element, [EXPIRED], true, hold)).not.toContain('data-executor-extend')
    expect(html(element, [EXPIRED], true, { ...hold, released_at: at })).toContain('data-executor-extend')
  })

  it('nor once its either/or alternative filled; while that one is open, it is', () => {
    const member = (id: string, state: ScenarioMember['state']): ScenarioMember => ({ id, group_id: 'g', label: null, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30', ticketed: false, state })
    const beside = (state: ScenarioMember['state']): string => html(createElement(ScenariosContext.Provider, { value: { members: [member(PLAN.id, 'closed'), member('other', state)], suggested: null } }, createElement(ExecutorLine, { plan: PLAN, end: END })), [EXPIRED], true)
    expect(beside('filled')).not.toContain('data-executor-extend')
    expect(beside('open')).toContain('data-executor-extend')
  })

  it('reads the broker’s clock from the order’s own two ends; an order that kept only one offers nothing', () => {
    expect(new Date((brokerNowOfOrder(EXPIRED, Date.now()) ?? 0) * 1000).toISOString()).toBe('2026-10-12T12:00:00.000Z')
    expect(brokerNowOfOrder({ ...EXPIRED, expires_at: null }, Date.now())).toBeNull()
    expect(line(END, [{ ...EXPIRED, expires_at: null }])).not.toContain('data-executor-extend')
  })
})
