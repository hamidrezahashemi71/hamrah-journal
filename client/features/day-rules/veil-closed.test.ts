import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import { localDay } from '../../../shared/time.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { AlertSentence } from '../live-guard/AlertRow.tsx'
import type { AlertsAnswer } from '../live-guard/api.ts'
import { DayGuardContext, type DayGuard } from '../live-guard/dayGuard.tsx'
import { GuardNow } from '../live-guard/GuardNow.tsx'
import en from '../live-guard/locale/en.ts'
import { useGuardNow } from '../live-guard/now/useGuardNow.ts'
import { DayRulesContext, useBalanceVeil, type DayRulesState } from './dayRules.ts'
import { VEIL } from './veil.ts'

/**
 * **The balance's switch fails CLOSED** (the owner, 2026-12-04; D-1142): until a read of today's rules has said the balance
 * shows, it is hidden — while the read is on its way, after it failed, and for an account the read is not of. Proved where
 * money is drawn beside the guard: the strip's alert sentence and the guard's box (through the real `useGuardNow`).
 */
const MINE = 'acct-mine'
const TODAY = localDay()
const RULES: DayRulesToday = { day: TODAY, gate: null, balance_shown: true, day_end: null, missed_urge: null, first_touch_warning: '', pause: null, live_orders: 0, trading_day: null }
const rulesOf = (over: Partial<DayRulesState> = {}): DayRulesState => ({
  accountId: MINE, status: 'ready', today: RULES, unveiled: false, revealed: new Set(), reveal: () => undefined, hide: () => undefined, ...over,
})
const SHOWN = rulesOf()
const FAILED = rulesOf({ status: 'failed', today: null })

const draw = (rules: DayRulesState, node: ReactNode): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(DayRulesContext, { value: rules }, node)))
const text = (markup: string): string => markup.replace(/<[^>]+>/g, '')

function Probe({ of }: { of: string | undefined }) {
  return createElement('i', null, useBalanceVeil(MINE).veiled(of) ? 'veiled' : 'shown')
}
const veil = (rules: DayRulesState, of?: string): string => text(draw(rules, createElement(Probe, { of })))
/** The calendar day before his tab's, on his own clock. */
const dayBefore = (): string => {
  const now = new Date()
  return localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
}

describe('the balance\'s switch, until a read says it shows', () => {
  it('is hidden while the read is on its way, and after it failed', () => {
    expect(veil(rulesOf({ status: 'loading', today: null }))).toBe('veiled')
    expect(veil(FAILED)).toBe('veiled')
    expect(veil(FAILED, TODAY)).toBe('veiled')
  })

  it('is hidden for an account the read is not of, and while the caller has no account yet', () => {
    expect(veil(rulesOf({ accountId: 'acct-other' }))).toBe('veiled')
    // The header asks with no id while its account loads (MonthHeader) — data-integrity-reviewer, item 0 note 1.
    const NoAccount = () => createElement('i', null, useBalanceVeil(null).veiled() ? 'veiled' : 'shown')
    expect(text(draw(SHOWN, createElement(NoAccount)))).toBe('veiled')
  })

  it('shows once a read said so — and hides when it said hidden', () => {
    expect(veil(SHOWN)).toBe('shown')
    expect(veil(rulesOf({ today: { ...RULES, balance_shown: false } }))).toBe('veiled')
  })

  it('with the broker\'s day unread, also hides the day before his tab\'s — never an earlier day', () => {
    expect(veil(FAILED, dayBefore())).toBe('veiled')
    const now = new Date()
    expect(veil(FAILED, localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2)))).toBe('shown')
    expect(veil(rulesOf({ today: { ...RULES, balance_shown: false } }), dayBefore())).toBe('shown')
  })

  it('is still lifted by the test harness\'s pin, and by his look', () => {
    expect(veil(rulesOf({ status: 'failed', today: null, unveiled: true }))).toBe('shown')
    expect(veil(rulesOf({ status: 'failed', today: null, revealed: new Set([`${MINE}:${TODAY}`]) }))).toBe('shown')
  })
})

describe('with the day\'s rules read failed', () => {
  const r1: AlertEvent = {
    id: 'r1', account_id: MINE, rule: 'R1', level: 2, subject: '', step: 75, broker_day: TODAY, broker_time: `${TODAY}T13:00:00`, day: TODAY,
    occurred_at: `${TODAY}T14:30:00+03:30`, measured: { day_pnl_minor: -15_037, limit_minor: 30_000 },
  }

  it('the strip\'s alert sentence draws no day\'s outcome in money', () => {
    expect(text(draw(SHOWN, createElement(AlertSentence, { alert: r1, words: en, currency: 'USD' })))).toContain('150.37')
    const failed = draw(FAILED, createElement(AlertSentence, { alert: r1, words: en, currency: 'USD' }))
    expect(failed).not.toContain('150.37')
    expect(text(failed)).toContain(VEIL)
  })

  const watching: GuardStatus = {
    state: 'watching', account_id: MINE, login: 53_270_668, at: `${TODAY}T15:26:00+03:30`, broker_day: TODAY, unavailable: [], unpriced: [],
    scale_differs: [], no_recorder: [], sizing: null, trades: null, day_pnl_minor: -5_000, balance_at_day_start_minor: 1_000_000,
    budget: { budget_minor: 30_000, halved: false, used: { state: 'known', open_risk_minor: 2_500, used_minor: 7_500 }, lock: null },
    prop: null, reader: 'never', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
  }
  const answer: AlertsAnswer = { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard: watching }
  const guard: DayGuard = { alerts: { data: answer, error: null, loading: false, reload: () => undefined }, weights: { state: 'none' }, live: true, ownRead: true }
  function Box() {
    const now = useGuardNow({ accountId: MINE, today: TODAY, currency: 'USD', noInstrument: false })
    return now === null ? null : createElement(GuardNow, { now, words: en, host: 'box' })
  }
  const box = (rules: DayRulesState): string => draw(rules, createElement(DayGuardContext, { value: guard }, createElement(Box)))

  it('the guard\'s box draws no money — its hidden form, in % of the day\'s start', () => {
    expect(text(box(SHOWN))).toContain('Risk left 225.00 of 300.00 USD')
    const failed = box(FAILED)
    expect(failed).not.toContain('USD')
    expect(text(failed)).not.toMatch(/\d+\.\d{2}(?! ?%)/)
    expect(text(failed)).toContain('Risk left 2.2 % of 3.0 %')
  })
})
