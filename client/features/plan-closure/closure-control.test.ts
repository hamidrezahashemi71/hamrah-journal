import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import type { PlanClosure } from '../../../shared/schemas/plan-closure.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext, wordsFor } from '../../app/locale/useWords.ts'
import { MISSED_PLAN_WORDS } from '../missed-plan/locale/index.ts'
import { PlanExecutorContext } from '../plan-executor/PlanExecutorContext.tsx'
import { ClosureControl } from './ClosureControl.tsx'
import { ClosureLine } from './ClosureLine.tsx'
import { PLAN_CLOSURE_WORDS } from './locale/index.ts'

/**
 * **How he ends an open plan — one control, and the line it leaves** (UX-11A1 items 1 + 8, D-1029). Static markup (D-034):
 * the presses are the routes' tests (`plan-closures.integration.test.ts`), the menu's items Radix's to open. Red-proofs,
 * each against this file alone: the ticketed branch taken out of `ClosureControl` — "a plan holding a ticket" red; the
 * line's words keyed WITHDRAWN for every source — "each own closure says what it was" red.
 */
const ID = '11111111-1111-4111-8111-000000000001'
const AT = '2026-11-19T12:58:00+03:30'
const html = (element: ReactElement, language: Language = 'fa'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, element))
const words = (language: Language) => wordsFor(PLAN_CLOSURE_WORDS, language)
const own = (source: 'WITHDRAWN' | 'EXPIRED' | 'LAPSED'): PlanClosure =>
  ({ id: 'c1', card_id: ID, source, order_ticket: null, order_state: null, broker_time: null, closed_at: AT, created_at: AT })

describe('the control on an open plan', () => {
  it('is «کنار گذاشتم» in one press, and a ▾ named in his words for the other two', () => {
    for (const language of ['fa', 'en'] as const) {
      const markup = html(createElement(ClosureControl, { card: { id: ID, mt5_ticket: null }, onChanged: () => undefined }), language)
      expect(markup).toContain('data-plan-closure-control')
      expect(markup).toMatch(new RegExp(`<button data-plan-withdraw="true"[^>]*>${words(language).withdraw}</button>`))
      expect(markup).toContain(`aria-label="${words(language).more}"`)
      expect(markup).toContain('aria-haspopup="menu"')
      // The other two wait in the menu: «از دست رفت» is no button of its own here.
      expect(markup).not.toContain('data-missed-mark')
    }
    expect(words('fa').withdraw).toBe('کنار گذاشتم')
  })

  it('a plan holding a ticket keeps «از دست رفت» alone — the broker’s own state closes it', () => {
    const markup = html(createElement(ClosureControl, { card: { id: ID, mt5_ticket: 'ORDER:385836186' }, onChanged: () => undefined }))
    expect(markup).toMatch(new RegExp(`<button data-missed-mark="true"[^>]*>${wordsFor(MISSED_PLAN_WORDS, 'fa').mark}</button>`))
    expect(markup).not.toContain('data-plan-withdraw')
    expect(markup).not.toContain('data-plan-closure-more')
  })
})

describe('the line a closure without evidence leaves', () => {
  it('each own closure says what it was, at his clock, with «باز کردن دوباره»', () => {
    const line = (source: 'WITHDRAWN' | 'EXPIRED' | 'LAPSED'): string => html(createElement(ClosureLine, { closure: own(source), onChanged: () => undefined }))
    expect(line('WITHDRAWN')).toContain('کنار گذاشته شد')
    expect(line('EXPIRED')).toContain('منقضی شد')
    expect(line('LAPSED')).toContain('خودش بسته شد — فرستاده نشد.')
    for (const source of ['WITHDRAWN', 'EXPIRED', 'LAPSED'] as const) {
      expect(line(source)).toContain(`data-plan-closure="${source}"`)
      expect(line(source)).toMatch(new RegExp(`<button[^>]*data-plan-reopen="true"[^>]*>${words('fa').reopen}</button>`))
    }
  })

  // UX-11 item 14(v): why it closed by itself, read from its own orders on the day's payload — never stored.
  it('a plan that closed by itself after its order ended says so', () => {
    const ordersOf = (): readonly ExecutorOrder[] => [{ status: 'EXPIRED' } as ExecutorOrder]
    const view = { accountId: 'a', enabled: true, currency: 'USD', ordersOf, readAt: 0, sweepOf: () => null, handHoldOf: () => null, changed: () => undefined, replacing: new Set<string>(), setReplacing: () => undefined }
    const markup = html(createElement(PlanExecutorContext, { value: view }, createElement(ClosureLine, { closure: own('LAPSED'), onChanged: () => undefined })))
    expect(markup).toContain('خودش بسته شد — سفارشش تمام شد و دوباره فرستاده نشد.')
  })
})
