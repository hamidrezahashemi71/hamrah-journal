import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { secondsLeft, triggerSlotOf } from './trigger.ts'
import { TriggerInBody } from './TriggerPress.tsx'

/**
 * **«تریگر زد» where «ارسال» would be** (UX-8 A2, D-978; no DOM layer here, D-034) — drawn in the body while the account's
 * switch is off (`TriggerInBody`; with it on, the plan's primary holds it — UX-11A2, `primary-face.test.ts`): a plan made from a prep level
 * (`trigger_required`, written at its create) and not stamped holds the press; stamped, it shows its minute and
 * «ارسال»'s place; any other plan is «ارسال»'s as before. The undo's seconds never go below zero.
 */
const PLAN = { id: '11111111-0000-4000-8000-000000000001', trigger_required: 1, triggered_at: null } as const
const html = (element: ReactElement, language: Language = 'fa'): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, element))

describe('the slot', () => {
  it('awaits on a prep plan not stamped, shows the stamp once pressed, and is «ارسال» on any other plan', () => {
    expect(triggerSlotOf(PLAN)).toBe('awaiting')
    expect(triggerSlotOf({ ...PLAN, triggered_at: '2026-11-11T08:12:30.000Z' })).toBe('triggered')
    expect(triggerSlotOf({ trigger_required: null, triggered_at: null })).toBe('send')
  })

  it('counts the undo down in whole seconds, and stops at nothing', () => {
    expect([secondsLeft(15_000, 0), secondsLeft(15_000, 14_001), secondsLeft(15_000, 16_000)]).toEqual([15, 1, 0])
  })
})

describe('as markup', () => {
  it('draws the press by its name, and nothing of «ارسال» while it waits', () => {
    const markup = html(createElement(TriggerInBody, { plan: PLAN as unknown as Card }))
    expect(markup).toContain('data-plan-trigger')
    expect(markup).toContain('>تریگر زد</button>')
    expect(markup).not.toContain('data-executor-send')
  })

  it('draws the stamp at his clock once pressed, and no press', () => {
    const markup = html(createElement(TriggerInBody, { plan: { ...PLAN, triggered_at: '2026-11-11T08:12:30.000Z' } as unknown as Card }))
    expect(markup).toContain('data-plan-triggered')
    expect(markup).not.toContain('data-plan-trigger=')
  })
})
