import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import type { ExecutorOrder, ExecutorStatus } from '../../../shared/schemas/executor-order.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext, wordsFor } from '../../app/locale/useWords.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import { OrderOffer, OrderPrimary } from './OrderPrimary.tsx'
import { PlanExecutorContext, type PlanExecutorView } from './PlanExecutorContext.tsx'

/**
 * **The plan's one primary, as markup** (UX-11 item 7, D-1035; static, D-034 — the presses are the routes' tests). The
 * send face is «متاتریدر» beside a rocket, named and tipped «ارسال به متاتریدر»; the live face «لغو سفارش»; never both,
 * and the manual «ثبت معامله» goes to the body while the switch is on. Red-proofed against this file alone: the record
 * drawn in the body whatever the switch.
 */
const PLAN = { id: '11111111-1111-4111-8111-000000000001', trigger_required: null, triggered_at: null } as unknown as Card
const RECORD = createElement('button', { 'data-record': '' }, 'Record the trade')
const order = (status: ExecutorStatus, cancelId: string | null = null, refusal: 'SEND_FAILED' | null = null) =>
  ({ id: 'k3f9x2ab', plan_card_id: PLAN.id, status, cancel_id: cancelId, cancel_at: cancelId === null ? null : new Date().toISOString(), cancel_refusal: refusal }) as unknown as ExecutorOrder
const view = (enabled: boolean, orders: readonly ExecutorOrder[] = []): PlanExecutorView => ({
  accountId: 'a', enabled, currency: 'USD', ordersOf: () => orders, readAt: Date.now(), sweepOf: () => null, handHoldOf: () => null, changed: () => undefined, replacing: new Set<string>(), setReplacing: () => undefined,
})
const html = (element: ReactElement, executor: PlanExecutorView, language: Language = 'fa'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(PlanExecutorContext.Provider, { value: executor }, element)))
const primary = (executor: PlanExecutorView, language: Language = 'fa'): string => html(createElement(OrderPrimary, { plan: PLAN, record: RECORD }), executor, language)
const offer = (executor: PlanExecutorView): string => html(createElement(OrderOffer, { plan: PLAN, record: RECORD }), executor)

describe('the primary', () => {
  it('no live order: «متاتریدر» with the rocket, its name and tooltip the whole «ارسال به متاتریدر» — and no cancel', () => {
    for (const language of ['fa', 'en'] as const) {
      const said = wordsFor(PLAN_EXECUTOR_WORDS, language)
      const markup = primary(view(true), language)
      expect(markup).toContain('data-executor-send')
      expect(markup).toContain(`aria-label="${said.send}"`)
      expect(markup).toMatch(new RegExp(`<svg[^>]*aria-hidden="true"[^>]*>.*</svg>${said.sendFace}</button>`))
      expect(markup).not.toContain('data-executor-cancel')
      expect(markup).not.toContain('data-record')
    }
    expect(wordsFor(PLAN_EXECUTOR_WORDS, 'fa').sendFace).toBe('متاتریدر')
  })

  it('a live order: «لغو سفارش» alone — pressable when placed, shut while written or being cancelled', () => {
    const placed = primary(view(true, [order('PLACED')]))
    expect(placed).toMatch(/<button[^>]*data-executor-cancel="true"[^>]*data-executor-cancel-state="ready"[^>]*>لغو سفارش<\/button>/)
    expect(placed).not.toContain('disabled')
    expect(placed).not.toContain('data-executor-send')
    expect(primary(view(true, [order('SENT')]))).toMatch(/data-executor-cancel-state="waiting"[^>]*>لغو سفارش</)
    expect(primary(view(true, [order('SENT')]))).toContain('disabled')
    expect(primary(view(true, [order('PLACED', 'c0ffee01')]))).toMatch(/data-executor-cancel-state="cancelling"[^>]*>در حال لغو</)
  })

  it('a refused cancel: «لغو سفارش» again, pressable — the same words as a placed order’s (EXEC-CANCEL-1)', () => {
    const refused = primary(view(true, [order('PLACED', 'dis3h3h1', 'SEND_FAILED')]))
    expect(refused).toMatch(/<button[^>]*data-executor-cancel="true"[^>]*data-executor-cancel-state="retry"[^>]*>لغو سفارش<\/button>/)
    expect(refused).not.toContain('disabled')
  })

  it('an ended order: «متاتریدر» again; a filled one: nothing', () => {
    expect(primary(view(true, [order('EXPIRED')]))).toContain('data-executor-send')
    expect(primary(view(true, [order('FILLED')]))).toBe('')
  })

  it('a pair with one half refused: «لغو سفارش», pressable, though the newest row is the refused one (PLAN-PARTS-2)', () => {
    const [one, two] = [{ ...order('PLACED'), part: 1, part_of: null }, { ...order('REFUSED'), id: 'half0002', part: 2, part_of: 'k3f9x2ab' }] as unknown as readonly [ExecutorOrder, ExecutorOrder]
    const markup = primary(view(true, [two, one]))
    expect(markup).toMatch(/data-executor-cancel-state="ready"[^>]*>لغو سفارش</)
    expect(markup).not.toContain('disabled')
    expect(markup).not.toContain('data-executor-send')
  })

  it('the switch off: «ثبت معامله» stays the primary', () => {
    const markup = primary(view(false, [order('PLACED')]))
    expect(markup).toContain('data-record')
    expect(markup).not.toContain('data-executor-send')
    expect(markup).not.toContain('data-executor-cancel')
  })
})

describe('the body’s offer row', () => {
  it('the switch on: the manual «ثبت معامله» in the lesser place; off: none of it — the header holds it', () => {
    expect(offer(view(true))).toContain('data-record')
    expect(offer(view(false))).not.toContain('data-record')
  })
})
