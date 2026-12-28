import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import type { PlanHandHold } from '../../../shared/schemas/plan-hand-hold.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { PlanExecutorContext, type PlanExecutorView } from '../plan-executor/PlanExecutorContext.tsx'
import { HandHold, StandingHold } from './HandHold.tsx'
import fa from './locale/fa.ts'

/**
 * **«دستی گذاشتم» on a plan** (UX-11A2, D-1037; static markup, D-034 — the presses are the routes' tests): one ghost press
 * while not held; held, one quiet line and «برداشتن», in every state of the plan (D-1276); none put on a plan holding its MetaTrader
 * ticket. Red-proofed against this file alone: a released row read as held; the hold of a linked plan not drawn; of an ended one.
 */
const PLAN = { id: '11111111-1111-4111-8111-000000000001', mt5_ticket: null } as unknown as Card
const view = (hold: PlanHandHold | null): PlanExecutorView => ({
  accountId: 'a', enabled: true, currency: 'USD', ordersOf: () => [], readAt: 0, sweepOf: () => null, handHoldOf: () => hold, changed: () => undefined, replacing: new Set<string>(), setReplacing: () => undefined,
})
const html = (plan: Card, hold: PlanHandHold | null, part: (props: { readonly plan: Card }) => ReactNode = HandHold): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' },
  createElement(PlanExecutorContext.Provider, { value: view(hold) }, createElement(part, { plan }))))
const HELD: PlanHandHold = { card_id: PLAN.id, account_id: 'a', held_at: '2026-11-19T07:12:00.000Z', released_at: null }

describe('the hand hold on a plan', () => {
  it('not held: one press in his word, named in full', () => {
    const markup = html(PLAN, null)
    expect(markup).toContain('data-hand-hold="off"')
    expect(markup).toContain(`aria-label="${fa.holdName}"`)
    expect(markup).toContain(`>${fa.hold}</button>`)
  })

  it('held: the quiet line and «برداشتن»; released again: the press', () => {
    const held = html(PLAN, HELD)
    expect(held).toContain('data-hand-hold="on"')
    expect(held).toContain('data-hand-release')
    expect(held).not.toContain('data-hand-hold="off"')
    expect(html(PLAN, { ...HELD, released_at: '2026-11-19T08:00:00.000Z' })).toContain('data-hand-hold="off"')
  })

  it('none on a plan holding its MetaTrader ticket — the broker’s state closes it', () => {
    expect(html({ ...PLAN, mt5_ticket: 'ORDER:356967001' }, null)).toBe('')
  })

  it('but a hold that stands on one is drawn with «برداشتن», without «kept open» (D-1276); released, nothing', () => {
    const linked = { ...PLAN, mt5_ticket: 'ORDER:356967001' }
    const held = html(linked, HELD)
    expect(held).toContain('data-hand-release')
    expect(held).toContain(`aria-label="${fa.standingReleaseName}"`)
    expect(held).not.toContain('پایان روز معاملاتی')
    expect(html(PLAN, HELD)).toContain('پایان روز معاملاتی')
    expect(html(linked, { ...HELD, released_at: '2026-11-19T08:00:00.000Z' })).toBe('')
  })

  it('under how a plan ended: the standing hold and «برداشتن»; none standing, nothing at all', () => {
    const standing = html(PLAN, HELD, StandingHold)
    expect(standing).toContain('data-hand-release')
    expect(standing).not.toContain('پایان روز معاملاتی')
    expect(html(PLAN, null, StandingHold)).toBe('')
    expect(html(PLAN, { ...HELD, released_at: '2026-11-19T08:00:00.000Z' }, StandingHold)).toBe('')
  })
})
