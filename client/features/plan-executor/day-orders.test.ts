import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import type { ExecutorOrder, ExecutorStatus } from '../../../shared/schemas/executor-order.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { askedInOrder, movedSince, orderEndOf, ordersNow } from './dayOrders.ts'
import { OrderEndMark } from './ExecutorLine.tsx'
import { PlanExecutorContext, type PlanExecutorView } from './PlanExecutorContext.tsx'

/**
 * **The day's orders, and what a compact row says of an end** (ORDER-END-1 part 1, D-1111; no DOM, D-034 — the timer and the read are
 * `plan-executor.spec.ts`'s). Red-proofs, this file alone: the watch's answer kept over a newer read of the day (the first case
 * red); a refusal of a cancel left out of what moves the day (the second); a late answer taken over a later-asked one (the third);
 * the mark drawn for a placed order (the fourth), or an earlier order's end while a newer one waits (the same).
 */
const ORDER: ExecutorOrder = {
  id: 'k3f9x2ab', account_id: 'a', plan_card_id: '11111111-1111-4111-8111-000000000001', login: 96_440, status: 'PLACED', refusal: null, retcode: null, risk_minor: 5_200,
  expires_broker: '2026-11-26T13:30:00', order_ticket: 'ORDER:1', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null,
  cancel_at: null, cancel_price: '3564.50', cancel_when: 'GE', expiry_kind: 'SPECIFIED', ended_broker: null, ended_cause: null,
  expires_at: '2026-11-26T11:30:00.000Z', replaces: null, last_ack_n: 1, created_at: '2026-11-26T11:01:00.000Z', updated_at: '2026-11-26T11:01:01.000Z',
}
/** His 2026-11-26: the Bid reached 3564.50 at 13:10:54 broker. */
const REMOVED: ExecutorOrder = { ...ORDER, status: 'REMOVED', ended_cause: 'PRICE', ended_broker: '2026-11-26T13:10:54', last_ack_n: 2 }
const ended = (status: ExecutorStatus): ExecutorOrder => ({ ...ORDER, status, refusal: status === 'REFUSED' ? 'MARKET_CLOSED' as never : null, ended_broker: '2026-11-26T13:10:54' })

describe('the orders in force between two reads of the day', () => {
  const day = [ORDER]
  it('are the watch’s answer, until the day itself is read again', () => {
    expect(ordersNow(day, null)).toBe(day)
    expect(ordersNow(day, { after: day, orders: [REMOVED] })).toEqual([REMOVED])
    const newer = [ORDER]
    expect(ordersNow(newer, { after: day, orders: [REMOVED] })).toBe(newer)
  })

  it('moved when anything a card reads of them did — an end, a cancel, its refusal — and not otherwise', () => {
    expect(movedSince([ORDER], [REMOVED])).toBe(true)
    const cancelled: ExecutorOrder = { ...ORDER, cancel_id: 'c0ffee01', cancel_reason: 'OWNER', cancel_at: '2026-11-26T11:05:00.000Z' }
    expect(movedSince([ORDER], [cancelled])).toBe(true)
    expect(movedSince([cancelled], [{ ...cancelled, cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031 }])).toBe(true)
    expect(movedSince([ORDER], [{ ...ORDER }])).toBe(false)
    expect(movedSince([ORDER], [])).toBe(true)
  })
})

describe('the day’s answers', () => {
  it('are taken in the order they were asked: a late one is dropped, and one never answered holds up none', () => {
    const { ask, takes } = askedInOrder()
    const [first, second, third] = [ask(), ask(), ask()]
    expect(takes(second)).toBe(true)
    expect(takes(first), 'asked before one already taken').toBe(false)
    expect(takes(third), 'the first never answered').toBe(true)
    expect(takes(ask())).toBe(true)
  })
})

describe('a compact row’s mark', () => {
  it('is the newest order’s end, and no live one’s', () => {
    for (const status of ['REMOVED', 'EXPIRED', 'REFUSED', 'UNSENT', 'FILLED'] as const) expect(orderEndOf([ended(status)])?.status).toBe(status)
    for (const status of ['SENT', 'PLACED', 'WOULD_PLACE'] as const) expect(orderEndOf([{ ...ORDER, status }])).toBeNull()
    expect(orderEndOf([])).toBeNull()
    expect(orderEndOf([{ ...ORDER, id: 'newer000' }, REMOVED])).toBeNull()
  })

  const mark = (orders: readonly ExecutorOrder[], language: Language): string => {
    const view: PlanExecutorView = { accountId: 'a', enabled: true, currency: 'USD', ordersOf: () => orders, readAt: 0, sweepOf: () => null, handHoldOf: () => null, changed: () => undefined, replacing: new Set<string>(), setReplacing: () => undefined }
    return renderToStaticMarkup(createElement(LanguageContext, { value: language },
      createElement(PlanExecutorContext.Provider, { value: view }, createElement(OrderEndMark, { plan: { id: ORDER.plan_card_id } as Card }))))
  }

  it('is one glyph named by the line itself — the words the folded row says', () => {
    expect(mark([REMOVED], 'fa')).toContain('aria-label="برداشته شد: Bid به 3564.50 رسید · 13:10 بروکر"')
    const markup = mark([REMOVED], 'en')
    expect(markup).toContain('role="img"')
    expect(markup).toContain('aria-label="Removed: the Bid reached 3564.50 · 13:10 broker time"')
    expect(markup).toContain('data-order-end="REMOVED"')
    expect(markup.replaceAll(/<[^>]+>/g, ''), 'no words of its own on the row').toBe('')
  })

  it('a two-target send: nothing while either half is live, then one glyph that says both (PLAN-PARTS-2, D-1239)', () => {
    const one: ExecutorOrder = { ...ended('EXPIRED'), id: 'half0001', part: 1 }
    const two: ExecutorOrder = { ...ended('REFUSED'), id: 'half0002', part: 2, part_of: one.id }
    expect(orderEndOf([two, { ...one, status: 'PLACED' }]), 'half 2 refused, half 1 waiting').toBeNull()
    expect(orderEndOf([two, { ...one, status: 'FILLED' }])?.status).toBe('FILLED')
    const markup = mark([two, one], 'en')
    expect(markup.match(/role="img"/g)).toHaveLength(1)
    expect(markup).toMatch(/aria-label="First half: Expired[^"]* · Second half: Refused/)
  })

  it('is nothing while the order is live, and for a plan never sent', () => {
    expect(mark([ORDER], 'fa')).toBe('')
    expect(mark([], 'fa')).toBe('')
  })
})
