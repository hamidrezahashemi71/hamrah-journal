import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST } from '../../../shared/card-kinds/index.ts'
import { isPlan, isTrade } from '../day-review/input.ts'
import { completionRowsOf, firstLine, PLAN_TEXT_MAX, type Listed } from './completion.ts'
import { StatsRefused, type Table } from './read-cells.ts'

/**
 * **«تکمیل داده‌ها»'s rows, pure** (PLAYS-1B item 1, D-996). Red-proofs, each against this file alone: a broker's closure
 * read as his withdrawal; a listed card with no dataset row drawn blank instead of refused.
 */
const COMMON = ['card_id', 'journal_day', 'occurred_at', 'direction', 'symbol', 'entry', 'state']
const trades: Table = {
  view: 'v_trades_enriched',
  header: [...COMMON, 'net'],
  rows: [['t1', '2026-10-20', '2026-10-20T09:00:00+03:30', 'LONG', 'XAUUSD', '4394.12', 'closed', '-4.71']],
}
const plans: Table = {
  view: 'v_plans_enriched',
  header: [...COMMON, 'closure_source'],
  rows: [
    ['p1', '2026-10-20', '2026-10-20T08:00:00+03:30', 'SHORT', 'XAUUSD', null, 'closed', 'WITHDRAWN'],
    ['p2', '2026-10-20', '2026-10-20T08:10:00+03:30', null, null, null, 'closed', 'BROKER'],
    ['p3', '2026-10-20', '2026-10-20T08:20:00+03:30', 'LONG', 'XAUUSD', null, 'not_taken', null],
  ],
}
const listed = (card_id: string, kind: Listed['kind'], plan_card_id: string | null = null): Listed => ({ card_id, kind, plan_card_id })
const TEXTS = new Map([['p1', 'fade the spike\nsecond line'], ['p9', 'the trade’s plan']])

describe('the rows', () => {
  it('draws a trade with its net, its plan’s text, and a plan with its state and its own text', () => {
    const rows = completionRowsOf([trades, plans], [listed('t1', 'TRADE', 'p9'), listed('p1', 'PLAN')], TEXTS)
    expect(rows).toEqual([
      { card_id: 't1', kind: 'TRADE', journal_day: '2026-10-20', occurred_at: '2026-10-20T09:00:00+03:30', direction: 'LONG', symbol: 'XAUUSD', entry: '4394.12', state: 'CLOSED', net_minor: -471, plan_text: 'the trade’s plan' },
      { card_id: 'p1', kind: 'PLAN', journal_day: '2026-10-20', occurred_at: '2026-10-20T08:00:00+03:30', direction: 'SHORT', symbol: 'XAUUSD', entry: null, state: 'WITHDRAWN', net_minor: null, plan_text: 'fade the spike' },
    ])
  })

  it('tells a closure by its closer — his or the sweep’s withdrawal, else the broker’s — and keeps the order it was listed in', () => {
    const rows = completionRowsOf([trades, plans], [listed('p3', 'PLAN'), listed('p2', 'PLAN'), listed('p1', 'PLAN')], new Map())
    expect(rows.map((row) => [row.card_id, row.state, row.plan_text])).toEqual([['p3', 'NOT_TAKEN', ''], ['p2', 'NOT_FILLED', ''], ['p1', 'WITHDRAWN', '']])
  })

  it('refuses a listed card the datasets do not hold, and a state its view does not name — never a blank row', () => {
    const ghost = () => completionRowsOf([trades, plans], [listed('ghost', 'TRADE')], new Map())
    expect(ghost).toThrow(StatsRefused)
    expect(ghost).toThrow('card ghost is listed but has no row in the datasets')
    const odd: Table = { ...plans, rows: [['p4', '2026-10-20', '2026-10-20T08:00:00+03:30', null, null, null, 'swept', null]] }
    expect(() => completionRowsOf([trades, odd], [listed('p4', 'PLAN')], new Map())).toThrow('unknown state swept')
  })
})

describe('which kinds', () => {
  it('a play is named on exactly the kinds the datasets draw — a new kind with one gets rows, never a refused page (reviewer’s note)', () => {
    const carrying = CARD_KIND_LIST.filter((kind) => Object.hasOwn(kind.schema.shape, 'setup_id')).map((kind) => kind.id).sort()
    const drawn = CARD_KIND_LIST.filter((kind) => isTrade({ kind: kind.id }) || isPlan({ kind: kind.id })).map((kind) => kind.id).sort()
    expect(carrying).toEqual(drawn)
  })
})

describe('a plan’s text on one line', () => {
  it('is its first line that says something, cut at the limit by character, never inside one', () => {
    expect(firstLine('\n  \n  buy the pullback  \nthen hold')).toBe('buy the pullback')
    expect(firstLine('')).toBe('')
    const long = '🙂'.repeat(PLAN_TEXT_MAX + 5)
    expect(Array.from(firstLine(long))).toHaveLength(PLAN_TEXT_MAX)
  })
})
