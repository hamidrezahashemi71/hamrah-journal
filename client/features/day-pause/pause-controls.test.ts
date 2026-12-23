import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import type { DayPause } from '../../../shared/schemas/day-pause.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayRulesContext, type DayRulesState } from '../day-rules/dayRules.ts'
import { DayStatus } from '../day-status/DayStatus.tsx'
import { dayStatusFacts } from '../day-status/summary.ts'
import { PauseControls } from './PauseControls.tsx'

/**
 * **«مکث» on the strip's end row, drawn** (PAUSE-1 §2.5, D-1122) — static markup (D-034). The row in reading order: the
 * written state (while paused) · pause ⇄ play (one press, two faces) · the stop (the caller's, here a stand-in). Each press
 * named (never an unnamed icon). Nothing on a day ended or with no measured clock but the caller's own.
 *
 * Red-proofs, each against this file alone: the pause press drawn while paused; the state's words left out (an icon alone);
 * the presses drawn on an ended day; the folded «وضعیت روز» saying the pause last, not first.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000002'
const PAUSE: DayPause = {
  id: '00000000-0000-4000-8000-000000000001', account_id: ACCOUNT, broker_day: '2026-12-02', paused_at: '2026-12-02T12:00:00.000Z',
  span: 'TIMED', ends_at: '2999-12-02T12:30:00.000Z', ended_at: null, ended_by: null,
}
const today = (over: Partial<DayRulesToday> = {}): DayRulesToday => ({
  day: '2026-12-02', gate: null, balance_shown: true, day_end: null, missed_urge: null, first_touch_warning: '', pause: null, live_orders: 0,
  trading_day: { ends_at: '2026-12-02T22:00:00.000Z', clock: { zone: 'broker', offset_minutes: 120 } }, ...over,
})
const rules = (value: DayRulesToday): DayRulesState => ({ accountId: ACCOUNT, status: 'ready', today: value, unveiled: true, revealed: new Set(), reveal: () => undefined, hide: () => undefined })
const STOP = createElement('button', { 'data-stand-in-stop': '' }, 'stop')

const draw = (value: DayRulesToday, node: ReactNode = createElement(PauseControls, { accountId: ACCOUNT }, STOP)): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(DayRulesContext, { value: rules(value) }, node)))

describe('the end row', () => {
  it('not paused: the pause press, named «مکث», opening a menu — then the stop', () => {
    const html = draw(today())
    expect(html).toMatch(/<button(?=[^>]*data-day-pause="true")(?=[^>]*aria-label="مکث")[^>]*>/)
    expect(html).toContain('aria-haspopup="menu"')
    expect(html).not.toContain('data-day-pause-resume')
    expect(html).not.toContain('data-day-pause-state')
    expect(html.indexOf('data-day-pause=')).toBeLessThan(html.indexOf('data-stand-in-stop'))
  })

  it('paused: the state in words first, then the play press named «ادامه», then the stop', () => {
    const html = draw(today({ pause: PAUSE }))
    expect(html).toMatch(/data-day-pause-state="TIMED"[^>]*>مکث تا 14:30 بروکر</)
    expect(html).toMatch(/<button(?=[^>]*data-day-pause-resume="true")(?=[^>]*aria-label="ادامه")[^>]*>/)
    expect(html).not.toMatch(/data-day-pause="true"/)
    expect(html.indexOf('data-day-pause-state')).toBeLessThan(html.indexOf('data-day-pause-resume'))
    expect(html.indexOf('data-day-pause-resume')).toBeLessThan(html.indexOf('data-stand-in-stop'))
  })

  it('an open pause says «مکث» alone', () => {
    expect(draw(today({ pause: { ...PAUSE, span: 'UNTIL_RESUMED' } }))).toMatch(/data-day-pause-state="UNTIL_RESUMED"[^>]*>مکث</)
  })

  it('on a day ended, or with no measured clock, draws no press — only the caller’s own', () => {
    for (const value of [today({ day_end: { ended_by: 'MANUAL', at: '2026-12-02T12:00:00.000Z', note: null } }), today({ day: null, trading_day: null })]) {
      const html = draw(value)
      expect(html).not.toContain('data-day-pause')
      expect(html).toContain('data-stand-in-stop')
    }
  })
})

describe('«وضعیت روز» folded', () => {
  it('names the pause FIRST while there is one, in its own isolated fact', () => {
    const facts = dayStatusFacts({ calls: [], symbols: [], survive: null, news: undefined, nowMs: 0, pause: 'مکث تا 14:30 بروکر' })
    const html = draw(today(), createElement(DayStatus, { facts, open: false, onOpenChange: () => undefined, children: null }))
    expect(html).toMatch(/<p[^>]*data-day-status-line[^>]*><bdi dir="auto" data-day-status-fact="pause">مکث تا 14:30 بروکر<\/bdi>/)
    const none = draw(today(), createElement(DayStatus, { facts: { ...facts, pause: null }, open: false, onOpenChange: () => undefined, children: null }))
    expect(none).not.toContain('data-day-status-fact="pause"')
  })
})
