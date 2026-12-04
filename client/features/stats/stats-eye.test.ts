import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { localDay } from '../../../shared/time.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayRulesContext, type DayRulesState } from '../day-rules/dayRules.ts'
import { REPORT } from './stats-fixture.ts'
import { StatsBody } from './StatsPage.tsx'

/**
 * **«آمار» reads the veil of the account it shows, and offers that account's eye** (the owner, 2026-12-04, decision 1 of
 * BATCH 5's report; D-1144). Item 0 (D-1142) made the switch fail closed, so «آمار» for an account other than the one
 * whose day rules the app reads — the day page's, else the last one he was on — drew its money hidden with no eye to
 * lift it; nor had «آمار» an eye for the rules account itself.
 *
 * Static markup (D-034): the body under the rules around it. That the page puts its own account's rules around it, and
 * that their read then decides, is `e2e/stats.spec.ts`'s; `AccountRules` itself, `day-rules/account-rules.test.ts`'s.
 * Written before the fix: RED on the old code for the eye. The eye's two bounds (data-integrity-reviewer, findings 1 and
 * 3): none outside its own account's rules, none while their read is on its way.
 */
// Today by his clock: while the page's own read is on its way, today is his tab's day (D-1142) — the rows are today's.
const TODAY = localDay()
const SHOWN = 'acct-on-stats'
const RULES = 'acct-of-the-rules'
const MONEY = ['942.00', '12.34', '70.00']

const report = (accountId: string): StatsReport => ({
  ...REPORT,
  account_id: accountId,
  trades: [{ ...REPORT.trades[0]!, journal_day: TODAY, occurred_at: `${TODAY}T10:42:00+03:30`, closed_day: TODAY, figure: { net_minor: 94_200, r_hundredths: 200, r_n: 1 }, swap_minor: -1_234, commission_minor: -7_000 }],
})

const rules = (accountId: string, shown: boolean, over: Partial<DayRulesState> = {}): DayRulesState => ({
  accountId, status: 'ready', today: { day: TODAY, balance_shown: shown } as DayRulesToday,
  unveiled: false, revealed: new Set(), reveal: () => undefined, hide: () => undefined, ...over,
})

const page = (state: DayRulesState, accountId: string): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(DayRulesContext, { value: state }, createElement(StatsBody, { report: report(accountId) }))))

/** The trades section alone: the money «آمار» veils today. */
const trades = (markup: string): string => /data-stats-section="trades"[\s\S]*?<\/section>/.exec(markup)?.[0] ?? ''

describe('«آمار» and the balance’s veil', () => {
  it('under another account’s rules: not that answer taken for its own — hidden, and no eye (it would lift the other)', () => {
    const section = trades(page(rules(RULES, true), SHOWN))
    for (const figure of MONEY) expect(section).not.toContain(figure)
    expect(section).not.toContain('data-veil-eye')
  })

  it('its own rules on their way: hidden, and no eye yet', () => {
    const section = trades(page(rules(SHOWN, false, { status: 'loading', today: null }), SHOWN))
    for (const figure of MONEY) expect(section).not.toContain(figure)
    expect(section).not.toContain('data-veil-eye')
  })

  it('its own rules’ read failed: hidden (fails closed), and the eye to lift it', () => {
    const section = trades(page(rules(SHOWN, false, { status: 'failed', today: null }), SHOWN))
    for (const figure of MONEY) expect(section).not.toContain(figure)
    expect(section).toMatch(/<button[^>]*aria-label="Show balance"[^>]*data-veil-eye="acct-on-stats"/)
  })

  it('the rules account with its balance hidden: hidden, and the eye to lift it', () => {
    const section = trades(page(rules(SHOWN, false), SHOWN))
    for (const figure of MONEY) expect(section).not.toContain(figure)
    expect(section).toMatch(/<button[^>]*aria-label="Show balance"[^>]*data-veil-eye="acct-on-stats"/)
  })

  it('a look: the money in the page, and the eye hides it again', () => {
    const section = trades(page(rules(SHOWN, false, { revealed: new Set([`${SHOWN}:${TODAY}`]) }), SHOWN))
    for (const figure of MONEY) expect(section).toContain(figure)
    expect(section).toMatch(/<button[^>]*aria-pressed="false"[^>]*aria-label="Hide balance"[^>]*data-veil-eye="acct-on-stats"/)
  })

  it('shown by its own read: the money in the page, and no eye', () => {
    const section = trades(page(rules(SHOWN, true), SHOWN))
    for (const figure of MONEY) expect(section).toContain(figure)
    expect(section).not.toContain('data-veil-eye')
  })
})
