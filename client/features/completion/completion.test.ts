import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Completion, CompletionRow } from '../../../shared/schemas/completion.ts'
import type { SetupInUse } from '../../../shared/schemas/setup.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { SettingsListsContext } from '../settings/lists.ts'
import { html, REPORT, text } from '../stats/stats-fixture.ts'
import { CompletionBody } from './CompletionPage.tsx'
import { PlayRows } from './PlayRows.tsx'

type Language = 'fa' | 'en'

/**
 * **«تکمیل داده‌ها» as drawn** (PLAYS-1B item 1, D-996) — static markup (D-034). Red-proofs, each against this file alone:
 * a plan's text drawn on a trade that has none; a pressed row still counted; the link dropped from the missed plans' row.
 */
const AT = '2026-11-13T08:00:00Z'
const setup = (id: string, name: string, version: string): SetupInUse => ({
  id, name, version, description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, retired_at: null, created_at: AT, updated_at: AT, checklist: [], cards: 0,
})
const SETUPS: SetupInUse[] = [setup('p1', 'PLAY-1', '1'), setup('p2', 'PLAY-2', '0')]

const row = (over: Partial<CompletionRow>): CompletionRow => ({
  card_id: 'c1', kind: 'TRADE', journal_day: '2026-10-21', occurred_at: '2026-10-21T10:42:00+03:30', direction: 'LONG', symbol: 'XAUUSD',
  entry: '2650.45', state: 'CLOSED', net_minor: 1250, plan_text: '', ...over,
})
const TRADE = row({ plan_text: 'buy the pullback to PDH' })
const PLAN = row({ card_id: 'c2', kind: 'PLAN', direction: 'SHORT', entry: '2671.10', state: 'MISSED', net_minor: null, plan_text: 'fade the spike' })
const OPEN = row({ card_id: 'c3', state: 'OPEN', net_minor: null, entry: null })
const COMPLETION: Completion = { account_id: 'acc', currency: 'USD', from: '2026-10-01', to: '2026-10-31', plays: [TRADE, PLAN, OPEN], no_r: [] }

const wrap = (child: ReactNode, language: Language): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language },
    createElement(SettingsListsContext, { value: { setups: SETUPS, sources: [], reload: () => undefined } }, child)))
const rows = (list: readonly CompletionRow[], language: Language = 'fa'): string =>
  wrap(createElement(PlayRows, { accountId: 'acc', currency: 'USD', rows: list, onSettled: () => undefined }), language)
const body = (completion: Completion, settled: readonly string[] = [], language: Language = 'fa'): string =>
  wrap(createElement(CompletionBody, { completion, settled: new Set(settled), onSettled: () => undefined }), language)
const rowOf = (markup: string, id: string): string => markup.match(new RegExp(`<li[^>]*data-completion-row="${id}"[^>]*>([\\s\\S]*?)</li>`))?.[1] ?? ''

describe('a row says enough to recognise the card', () => {
  it('a closed trade: its day in both calendars, its time, kind, side, symbol, entry, net and its plan’s text', () => {
    const facts = text(rowOf(rows([TRADE]), 'c1'))
    expect(facts).toContain('2026-10-21')
    expect(facts).toContain('29 مهر') // the Jalali day beside it (UX rule 6)
    expect(facts).toContain('10:42')
    expect(facts).toContain('10:42معاملهخرید') // the kind by its name, between the time and the side (UX-11 item 5)
    expect(facts).toContain('خرید')
    expect(facts).toContain('XAUUSD')
    expect(facts).toContain('2650.45')
    expect(facts).toContain('+12.50 USD')
    expect(facts).toContain('buy the pullback to PDH')
  })

  it('a plan: what became of it in words, never money; its own text, in its own direction', () => {
    const markup = rowOf(rows([PLAN]), 'c2')
    expect(text(markup)).toContain('10:42پلنفروش')
    expect(text(markup)).toContain('فروش')
    expect(markup).toMatch(/data-completion-result="MISSED"[^>]*>از دست رفت<\/span>/) // the words alone — no money in it
    expect(markup).toMatch(/dir="auto"[^>]*data-completion-text[^>]*>fade the spike</)
  })

  it('an open trade with no plan: «باز», no entry, and no text line at all', () => {
    const markup = rowOf(rows([OPEN]), 'c3')
    expect(text(markup)).toContain('باز')
    expect(markup).not.toContain('data-completion-text')
  })

  it('offers every play he still trades and «بدون پلی», none pressed', () => {
    const markup = rowOf(rows([TRADE]), 'c1')
    expect([...markup.matchAll(/data-chip="([^"]+)"/g)].map((match) => match[1])).toEqual(['p1', 'p2', 'NONE'])
    expect(markup).not.toContain('aria-pressed="true"')
  })
})

describe('what remains', () => {
  it('counts the rows, less those pressed since the read', () => {
    expect(text(body(COMPLETION))).toContain('بدون پلی: 3 مانده')
    expect(text(body(COMPLETION, ['c1']))).toContain('بدون پلی: 2 مانده')
    expect(rowOf(body(COMPLETION, ['c1']), 'c1')).toBe('')
    expect(text(body(COMPLETION, [], 'en'))).toContain('With no play: 3 left')
  })

  it('says, when none is left, that every card of the range has a play — and draws no row', () => {
    const empty = body({ ...COMPLETION, plays: [] })
    expect(text(empty)).toContain('بدون پلی: 0 مانده')
    expect(empty).toMatch(/data-completion-empty[^>]*>همهٔ معامله‌ها و پلن‌های این بازه پلی دارند.</)
    expect(empty).not.toContain('data-completion-row')
  })
})

describe('the way in from «آمار»', () => {
  it('is on the never-tagged row of each table, for the page’s account and range — and on no other row', () => {
    const untaggedMissed = { ...REPORT.missed_plays[0], play: null, versions: [] } as (typeof REPORT.missed_plays)[number]
    const markup = html({ ...REPORT, missed_plays: [...REPORT.missed_plays, untaggedMissed] })
    const href = `#/complete?account=${REPORT.account_id}&amp;from=${REPORT.from}&amp;to=${REPORT.to}`
    const links = [...markup.matchAll(/<tr[^>]*data-(missed-)?play="([^"]*)"[^>]*>[\s\S]*?<\/tr>/g)]
      .filter((match) => match[0].includes('data-complete-link'))
      .map((match) => [match[1] === undefined ? 'plays' : 'missed', match[2], match[0].includes(`href="${href}"`)])
    expect(links).toEqual([['plays', '', true], ['missed', '', true]])
  })
})
