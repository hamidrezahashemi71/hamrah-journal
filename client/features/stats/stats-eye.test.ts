import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { localDay } from '../../../shared/time.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayRulesContext, type DayRulesState } from '../day-rules/dayRules.ts'
import { PageEye, PageMoneyScope, type PageMoney } from '../day-rules/index.ts'
import { REPORT } from './stats-fixture.ts'
import { STATS_MONEY_KEY, readStatsChoice, writeStatsChoice } from './statsChoice.ts'
import { StatsBody } from './StatsPage.tsx'

/**
 * **«آمار»'s own eye, above its blocks** (STATS-EYE-1, D-1156; the owner's ruling 2026-12-05, session 1's question 1: «آمار»
 * gets its own show / hide). Before it, D-1144 put the account's eye in the trades heading, and only while the rule hid
 * the balance. CHANGED BY THAT RULING: D-1144's six cases here asserted the eye in the trades section; the eye is now ONE
 * control beside the period, for every block, so each case asserts it there — the same states, the same money, never
 * loosened — and the table grows by the page's own hide.
 *
 * Static markup (D-034): the page's pieces as `AccountStats` puts them — the page's hide (`PageMoneyScope`) around the period's
 * row with its eye (`PageEye`) and the body. That the page holds its choice, remembers it and wires the eye is
 * `e2e/stats.spec.ts`'s; the presses and the look counted once, `day-rules/page-eye.test.ts`'s.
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

const page = (state: DayRulesState, accountId: string, money: PageMoney = 'by-rule'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(DayRulesContext, { value: state },
    createElement(PageMoneyScope, { money, children: createElement(Fragment, null,
      createElement('div', { 'data-stats-range': '' }, createElement(PageEye, { accountId, onMoney: () => undefined })),
      createElement(StatsBody, { report: report(accountId) })) }))))

/** The trades section alone, and the period's row alone. */
const trades = (markup: string): string => /data-stats-section="trades"[\s\S]*?<\/section>/.exec(markup)?.[0] ?? ''
const range = (markup: string): string => /<div data-stats-range="">[\s\S]*?<\/div>/.exec(markup)?.[0] ?? ''
const LOOKED = { revealed: new Set([`${SHOWN}:${TODAY}`]) }

describe('«آمار» and the balance’s veil — one eye, beside the period', () => {
  it('under another account’s rules: not that answer taken for its own — hidden, and no eye (it would lift the other)', () => {
    const markup = page(rules(RULES, true), SHOWN)
    for (const figure of MONEY) expect(trades(markup)).not.toContain(figure)
    expect(markup).not.toMatch(/data-(page|veil)-eye/)
  })

  it('its own rules on their way: hidden, and no eye yet', () => {
    const markup = page(rules(SHOWN, false, { status: 'loading', today: null }), SHOWN)
    for (const figure of MONEY) expect(trades(markup)).not.toContain(figure)
    expect(markup).not.toMatch(/data-(page|veil)-eye/)
  })

  it('its own rules’ read failed: hidden (fails closed), and the eye to lift it', () => {
    const markup = page(rules(SHOWN, false, { status: 'failed', today: null }), SHOWN)
    for (const figure of MONEY) expect(trades(markup)).not.toContain(figure)
    expect(range(markup)).toMatch(/<button[^>]*aria-label="Show balance"[^>]*data-page-eye="acct-on-stats"/)
  })

  it('the rules account with its balance hidden: hidden, and the eye to lift it', () => {
    const markup = page(rules(SHOWN, false), SHOWN)
    for (const figure of MONEY) expect(trades(markup)).not.toContain(figure)
    expect(range(markup)).toMatch(/<button[^>]*aria-label="Show balance"[^>]*data-page-eye="acct-on-stats"/)
  })

  it('a look: the money in the page, and the eye hides it again', () => {
    const markup = page(rules(SHOWN, false, LOOKED), SHOWN)
    for (const figure of MONEY) expect(trades(markup)).toContain(figure)
    expect(range(markup)).toMatch(/<button[^>]*aria-pressed="false"[^>]*aria-label="Hide balance"[^>]*data-page-eye="acct-on-stats"/)
  })

  it('shown by its own read: the money in the page, and the eye to hide it', () => {
    const markup = page(rules(SHOWN, true), SHOWN)
    for (const figure of MONEY) expect(trades(markup)).toContain(figure)
    expect(range(markup)).toMatch(/<button[^>]*aria-pressed="false"[^>]*aria-label="Hide balance"[^>]*data-page-eye="acct-on-stats"/)
  })

  it('the page hidden by its own eye — shown by the rule, or by a look — no money, and the eye to show it again', () => {
    for (const state of [rules(SHOWN, true), rules(SHOWN, false, LOOKED)]) {
      const markup = page(state, SHOWN, 'hidden')
      for (const figure of MONEY) expect(trades(markup)).not.toContain(figure)
      expect(range(markup)).toMatch(/<button[^>]*aria-pressed="true"[^>]*aria-label="Show balance"[^>]*data-page-eye="acct-on-stats"/)
    }
  })

  it('the eye is the page’s, ONE: none left in the trades heading', () => {
    expect(trades(page(rules(SHOWN, false), SHOWN))).not.toMatch(/data-(page|veil)-eye/)
    expect(page(rules(SHOWN, false), SHOWN).match(/<button[^>]*data-page-eye/g)).toHaveLength(1)
  })
})

describe('«آمار»’s choice, remembered by this browser', () => {
  const memory = (held: Record<string, string> = {}) => ({
    held,
    getItem: (key: string): string | null => held[key] ?? null,
    setItem: (key: string, value: string): void => { held[key] = value },
  })
  const refusing = { getItem: (): string | null => { throw new Error('blocked') }, setItem: (): void => { throw new Error('blocked') } }

  it('is the rule’s unless this browser said hidden — and says it back', () => {
    const storage = memory()
    expect(readStatsChoice(() => storage)).toBe('by-rule')
    expect(writeStatsChoice(() => storage, 'hidden')).toBe(true)
    expect(storage.held).toEqual({ [STATS_MONEY_KEY]: 'hidden' })
    expect(readStatsChoice(() => storage)).toBe('hidden')
    writeStatsChoice(() => storage, 'by-rule')
    expect([storage.held[STATS_MONEY_KEY], readStatsChoice(() => storage)]).toEqual(['shown', 'by-rule'])
  })

  it('a storage that throws reads as the rule’s and writes nothing — never an error', () => {
    expect(readStatsChoice(() => refusing)).toBe('by-rule')
    expect(writeStatsChoice(() => refusing, 'hidden')).toBe(false)
  })
})
