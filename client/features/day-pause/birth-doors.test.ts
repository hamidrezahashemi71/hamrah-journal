import * as Menu from '@radix-ui/react-dropdown-menu'
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import type { DayPause } from '../../../shared/schemas/day-pause.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayRulesContext, type DayRulesState } from '../day-rules/dayRules.ts'
import { PlanOfferButtons } from '../plan-build/PlanOfferButtons.tsx'
import { DuplicateEntry } from '../plan-duplicate/DuplicateMenuItem.tsx'
import { pasteAnswer } from '../scan/paste/pasteAnswer.ts'
import { useFastPlanBirth, useFormBirth, usePlanBirth, useShutKinds } from './birth.tsx'

/**
 * **Every door of a new plan, shut while the day is paused** (PAUSE-1 §2.3, D-1124) — static markup (D-034), under today's rules
 * as `DayRulesProvider` gives them. The one sentence (timed / open), the kinds the picker shuts (the registry's), the plan
 * form's line, «ساخت #plan» `aria-disabled` as a tooltip's trigger, and «تکثیر» shut with the sentence — each open again with
 * no pause, and with no measured clock.
 *
 * Red-proofs, each against this file alone: the sentence's time on his own clock; «ساخت #plan» drawn open while paused; «تکثیر»
 * offered while paused; the form's line without «متن شما نگه داشته می‌شود.»; «پلن سریع» open while paused, and once the day is over.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000002'
const PAUSE: DayPause = {
  id: '00000000-0000-4000-8000-000000000001', account_id: ACCOUNT, broker_day: '2026-12-02', paused_at: '2026-12-02T12:00:00.000Z',
  span: 'TIMED', ends_at: '2999-12-02T12:30:00.000Z', ended_at: null, ended_by: null,
}
const today = (pause: DayPause | null): DayRulesToday => ({
  day: '2026-12-02', gate: null, balance_shown: true, day_end: null, missed_urge: null, first_touch_warning: '', pause, live_orders: 0,
  trading_day: { ends_at: '2026-12-02T22:00:00.000Z', clock: { zone: 'broker', offset_minutes: 120 } },
})
const rules = (value: DayRulesToday): DayRulesState => ({ accountId: ACCOUNT, status: 'ready', today: value, unveiled: true, revealed: new Set(), reveal: () => undefined, hide: () => undefined })
const draw = (pause: DayPause | null, node: ReactNode): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(DayRulesContext, { value: rules(today(pause)) }, node)))

const TIMED = 'روز تا 14:30 بروکر در مکث است — تا آن وقت پلن تازه ساخته نمی‌شود.'
const OPEN = 'روز در مکث است — تا ادامه ندهید پلن تازه ساخته نمی‌شود.'

function Probe({ of }: { of: 'birth' | 'kinds' | 'form' | 'form-none' | 'fast' }) {
  const fast = useFastPlanBirth(ACCOUNT)
  const birth = usePlanBirth(ACCOUNT)
  const kinds = useShutKinds(ACCOUNT)
  const form = useFormBirth(of === 'form-none' ? null : ACCOUNT)
  const said = of === 'fast' ? String(fast) : of === 'birth' ? String(birth) : of === 'kinds' ? [...kinds.keys()].join(',') : `${String(form.shut)}|${form.line ?? ''}`
  return createElement('output', null, said)
}
const probe = (pause: DayPause | null, of: 'birth' | 'kinds' | 'form' | 'form-none' | 'fast'): string =>
  /<output>(.*)<\/output>/.exec(draw(pause, createElement(Probe, { of })))?.[1] ?? ''

describe('the one sentence', () => {
  it('says until when on the broker clock, or until he resumes — and nothing with no pause', () => {
    expect(probe(PAUSE, 'birth')).toBe(TIMED)
    expect(probe({ ...PAUSE, span: 'UNTIL_RESUMED' }, 'birth')).toBe(OPEN)
    expect(probe(null, 'birth')).toBe('null')
  })

  it('shuts «پلن سریع» too — and once his day is over, with the day’s end said (FAST-PLAN-1, D-1213)', () => {
    const over: DayRulesToday = { ...today(null), day_end: { ended_by: 'MANUAL', at: '2026-12-02T15:00:00.000Z', note: null } }
    const ended = renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(DayRulesContext, { value: rules(over) }, createElement(Probe, { of: 'fast' }))))
    expect(probe(PAUSE, 'fast')).toBe(TIMED)
    expect(probe(null, 'fast')).toBe('null')
    expect(ended).toContain('روز تمام شده — تا پایان روز معاملاتی هیچ پلنی فرستاده نمی‌شود.')
  })

  it('shuts the registry’s kinds — the #plan — while paused, none otherwise', () => {
    expect(probe(PAUSE, 'kinds')).toBe('PLAN')
    expect(probe(null, 'kinds')).toBe('')
  })

  it('the plan form’s line: the sentence and «متن شما نگه داشته می‌شود.», its save shut — for a new plan only', () => {
    expect(probe(PAUSE, 'form')).toBe(`true|${TIMED} متن شما نگه داشته می‌شود.`)
    expect(probe(null, 'form')).toBe('false|')
    expect(probe(PAUSE, 'form-none')).toBe('false|')
  })
})

describe('«ساخت #plan»', () => {
  const offer = { holds: 'SCENARIO', symbol: 'XAUUSD', scenario: { symbol: 'XAUUSD', direction: 'SHORT', entry: '2902.50', stop: '2905.00', target: '2895.00', trigger: 't', invalidation: 'i' } } as const
  const buttons = createElement(PlanOfferButtons, { accountId: ACCOUNT, source: { card_id: PAUSE.id }, offer, instruments: [], onPlan: () => undefined })
  const tag = (html: string): string => /<button[^>]*data-plan-build="scenario"[^>]*>/.exec(html)?.[0] ?? ''

  it('is aria-disabled while paused, a tooltip’s trigger that says why — and open with no pause', () => {
    const shut = tag(draw(PAUSE, buttons))
    expect(shut).toContain('aria-disabled="true"')
    expect(shut).toContain('data-state="closed"')
    expect(tag(draw(null, buttons))).not.toContain('aria-disabled')
  })
})

describe('«تکثیر»', () => {
  const entry = (paused: string | null): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' },
      createElement(Menu.Root, { open: true, modal: false }, createElement(Menu.Content, { forceMount: true }, createElement(DuplicateEntry, { offer: { offered: true }, paused, onPress: () => undefined })))))

  it('is shut while paused, saying the pause’s sentence inline — offered as before with none', () => {
    const shut = entry(TIMED)
    expect(shut).toMatch(/data-duplicate="paused"[^>]*>تکثیر/)
    expect(shut).toContain('aria-disabled="true"')
    expect(shut).toContain(`role="alert">${TIMED}</p>`)
    expect(shut).not.toContain('سفارشی از این پلن')
    const open = entry(null)
    expect(open).toMatch(/data-duplicate="offered"[^>]*>تکثیر/)
    expect(open).not.toContain('aria-disabled')
  })
})

describe('a pasted plan (SCAN-2, D-1267)', () => {
  const said = (pause: DayPause | null): unknown => {
    const shut = probe(pause, 'birth')
    return pasteAnswer('HAMRAH-PLAN 2\nEND', { isToday: true, paused: shut === 'null' ? null : shut, ready: true, facts: { instruments: [], setups: [], brokerNow: null, login: null, seenAt: PAUSE.paused_at } })
  }

  it('opens no form while paused, and says the pause’s own sentence — read for what it is with none', () => {
    expect(said(PAUSE)).toEqual({ say: 'PAUSED', line: TIMED })
    expect(said(null)).toMatchObject({ say: 'REFUSED' })
  })
})
