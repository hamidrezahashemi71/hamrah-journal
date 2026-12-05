import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import type { SignalTable, SignalTableGroup } from '../../../shared/schemas/signal-table.ts'
import { localDay } from '../../../shared/time.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayRulesContext, type DayRulesState } from '../day-rules/dayRules.ts'
import { ShadowSignalsTableView } from './ShadowSignalsTable.tsx'

/** «آمار»'s table (SIG-HIST-1 item 4, D-1078): by structure and all, taken beside not taken, the rest apart, his words. */
const expectancy = (n: number, net: number, r: number) => ({ n, net_minor: net, r_hundredths: r, r_n: n, r_unknown_n: 0, r_low_hundredths: r - 50, r_high_hundredths: r + 50 })
const group = (key: SignalTableGroup['key'], extra: Partial<SignalTableGroup> = {}): SignalTableGroup => ({
  key, signals: 4, counts: { TARGET: 1, STOP: 2, BE: 0, TIME: 0, UNFILLED: 1 }, not_judged: 0, action_unknown: 0, rule_would_not: 1,
  not_taken: { n: 3, expectancy: expectancy(2, -10_000, -100) }, taken: { n: 1, expectancy: expectancy(1, 22_000, 220) }, ...extra,
})
const TABLE: SignalTable = {
  groups: [group('RANGE'), group('NONE', { signals: 1, counts: { TARGET: 0, STOP: 0, BE: 0, TIME: 0, UNFILLED: 0 }, not_judged: 1, action_unknown: 1, rule_would_not: 0, not_taken: { n: 0, expectancy: null }, taken: { n: 0, expectancy: null } }), group('ALL', { signals: 5 })],
  hours: [12, 15], currency: 'USD',
}
const ACCOUNT = 'acct-of-the-page'
/** The day rules of `accountId`, read — the balance shown unless said (the veil's own cases below). */
const rulesOf = (balance: 'shown' | 'hidden', accountId = ACCOUNT): DayRulesState => ({
  accountId, status: 'ready', today: { day: localDay(), balance_shown: balance === 'shown' } as DayRulesToday,
  unveiled: false, revealed: new Set(), reveal: () => undefined, hide: () => undefined,
})
const html = (language: Language, table: SignalTable | null, filters = {}, rules = rulesOf('shown')): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(DayRulesContext, { value: rules },
    createElement(ShadowSignalsTableView, { table, accountId: ACCOUNT, filters, onFilters: () => undefined }))))

describe('the table', () => {
  it('one row per structure that holds a signal, then all — in his words', () => {
    const markup = html('fa', TABLE)
    expect(markup.match(/data-shadow-group="[A-Z]+"/g)).toEqual(['data-shadow-group="RANGE"', 'data-shadow-group="NONE"', 'data-shadow-group="ALL"'])
    expect(markup).toContain('<th scope="row">رنج</th>')
    expect(markup).toContain('<th scope="row">همه</th>')
    expect(markup).toContain('>گرفته‌نشده</th><th scope="col">گرفته‌شده</th><th scope="col">قانون نمی‌گرفت</th>')
  })

  it('each side: its n, then money and R per filled walk, the interval, marked under the page\'s minimum n', () => {
    const markup = html('en', TABLE)
    const taken = markup.match(/data-cell="taken">(.*?)<\/td>/)?.[1] ?? ''
    expect(taken.replace(/ class="[^"]*"/g, '')).toBe('<span>n 1</span> <span dir="ltr">+220.00<span dir="auto"> USD</span></span> <bdi dir="ltr">+2.20R</bdi>'
      + '<span> <bdi dir="ltr">+1.70R … +2.70R</bdi></span><span data-small-sample="true"> small sample</span>')
    expect(markup).toContain('+1.70R … +2.70R')
    expect(markup.match(/data-small-sample/g)).toHaveLength(4) // 2 and 1 filled walks, under 20 — in RANGE and ALL
  })

  it('behind the balance’s veil: «••••» in the money’s place, the R and its interval kept (STATS-HIDE-1, D-1150 — marker m)', () => {
    for (const rules of [rulesOf('shown', 'another-account'), { ...rulesOf('shown'), status: 'failed' as const, today: null }]) {
      expect(html('en', TABLE, {}, rules), 'another account’s rules, or none read: hidden').not.toContain('220.00')
    }
    const markup = html('en', TABLE, {}, rulesOf('hidden'))
    const taken = markup.match(/data-cell="taken">(.*?)<\/td>/)?.[1] ?? ''
    expect(taken.replace(/ class="[^"]*"/g, '')).toBe('<span>n 1</span> <span data-veiled="true">••••</span> <bdi dir="ltr">+2.20R</bdi>'
      + '<span> <bdi dir="ltr">+1.70R … +2.70R</bdi></span><span data-small-sample="true"> small sample</span>')
    for (const figure of ['220.00', '100.00', 'USD']) expect(markup).not.toContain(figure)
  })

  it('nothing to average is said as nothing; a not-known action is counted apart', () => {
    const markup = html('en', TABLE)
    expect(markup).toContain('data-cell="not-taken"><span class="tabular">n 0</span></td>')
    expect(markup).toContain('not known whether taken: 1')
  })

  it('offers the range\'s hours, and says when the filters leave nothing', () => {
    const markup = html('en', TABLE)
    expect(markup).toContain('<option value="" selected="">All hours</option><option value="12">12:00</option><option value="15">15:00</option>')
    expect(html('en', { ...TABLE, groups: [] })).toContain('No shadow signal with these filters.')
    expect(html('en', null)).not.toContain('<table')
  })
})
