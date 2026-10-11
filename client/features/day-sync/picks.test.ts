import { describe, expect, it } from 'vitest'

import type { SyncRow } from '../../../shared/day-sync/proposal.ts'
import { legsAfter } from '../../../shared/day-sync/renumber.ts'
import { choose, defaultPicks, notAddsOf, picked } from './picks.ts'

/** Just enough of a row for the picks: its ticket, its default, its plan, whether a typed twin is beside it. */
function row(ticket: string, overrides: Partial<SyncRow> = {}): SyncRow {
  return {
    ticket, kind: 'TRADE', day: '2026-10-06', symbol: 'XAUUSD', columns: { occurred_at: '2026-10-06T12:00:00+03:30' }, broker_time: '2026-10-06T11:30:00',
    scale: 100, clock_assumed: false, plan: null, settles: null, twin: null, link: null, deleted: null, plan_twin: null, opening_sum: null, closure: null, add: null, choice: 'write', ...overrides,
  }
}

const TWIN = { card_id: 'typed', occurred_at: '2026-10-06T12:05:00+03:30', updated_at: '2026-10-06T12:05:00+03:30' }
const LINK = { fills: ['mt5_ticket' as const], keeps: [] }
const plan = row('ORDER:1', { kind: 'PLAN' })
const trade = row('DEAL:2', { plan: { row_ticket: 'ORDER:1' } })

describe('the picks of one preview', () => {
  it('start at each row’s own default — and a default is never a link (R-a)', () => {
    const rows = [row('DEAL:1'), row('DEAL:2', { twin: TWIN, choice: 'skip' }), row('DEAL:3', { choice: 'skip' })]
    expect(picked(rows, defaultPicks(rows))).toEqual({ ticked: ['DEAL:1'], linked: [], with_plan: [] })
  })

  it('choosing a trade brings the plan row it is recorded from; skipping the plan skips its trade', () => {
    const rows = [{ ...plan, choice: 'skip' as const }, { ...trade, choice: 'skip' as const }]
    const chosen = choose(rows, defaultPicks(rows), 'DEAL:2', 'link')
    expect(picked(rows, chosen)).toEqual({ ticked: ['ORDER:1'], linked: ['DEAL:2'], with_plan: [] })
    expect(picked(rows, choose(rows, chosen, 'ORDER:1', 'skip'))).toEqual({ ticked: [], linked: [], with_plan: [] })
  })

  it('brings a plan row beside a plan he typed as a link, never as a second plan', () => {
    const rows = [{ ...plan, twin: TWIN, link: LINK, choice: 'skip' as const }, { ...trade, choice: 'skip' as const }]
    expect(picked(rows, choose(rows, defaultPicks(rows), 'DEAL:2', 'write'))).toEqual({ ticked: ['DEAL:2'], linked: ['ORDER:1'], with_plan: [] })
  })

  it('leaves a plan row he already chose as he chose it', () => {
    const rows = [plan, trade]
    const linkedPlan = choose(rows, defaultPicks(rows), 'ORDER:1', 'link')
    expect(picked(rows, choose(rows, linkedPlan, 'DEAL:2', 'write'))).toEqual({ ticked: ['DEAL:2'], linked: ['ORDER:1'], with_plan: [] })
  })

  it('sends his typed plan only for a row still written or linked (D-326)', () => {
    const rows = [row('DEAL:3', { plan_twin: TWIN })]
    const picks = defaultPicks(rows)
    expect(picked(rows, picks, new Set(['DEAL:3'])).with_plan).toEqual(['DEAL:3'])
    expect(picked(rows, choose(rows, picks, 'DEAL:3', 'skip'), new Set(['DEAL:3'])).with_plan).toEqual([])
  })

  /** 23B-1d: a result travels with the trade row it settles, and through it with that trade's plan row. */
  it('choosing a result brings its trade row and that trade’s plan row; skipping the plan skips all three', () => {
    const result = row('DEAL:3', { kind: 'RESULT', settles: { row_ticket: 'DEAL:2' }, choice: 'skip' })
    const rows = [{ ...plan, choice: 'skip' as const }, { ...trade, choice: 'skip' as const }, result]
    const chosen = choose(rows, defaultPicks(rows), 'DEAL:3', 'write')
    expect(picked(rows, chosen)).toEqual({ ticked: ['ORDER:1', 'DEAL:2', 'DEAL:3'], linked: [], with_plan: [] })
    expect(picked(rows, choose(rows, chosen, 'ORDER:1', 'skip'))).toEqual({ ticked: [], linked: [], with_plan: [] })
  })

  it('brings a trade row beside his typed #trade as a link; a result’s own twin has no link and is written', () => {
    const result = row('DEAL:3', { kind: 'RESULT', settles: { row_ticket: 'DEAL:2' }, twin: TWIN, choice: 'skip' })
    const rows = [row('DEAL:2', { twin: TWIN, link: LINK, choice: 'skip' }), result]
    expect(picked(rows, choose(rows, defaultPicks(rows), 'DEAL:3', 'write'))).toEqual({ ticked: ['DEAL:3'], linked: ['DEAL:2'], with_plan: [] })
  })

  /** Linking his typed trade brings back the result skipped only because of it — never one beside a result he typed. */
  it('choosing a trade row back brings back its results, unless a result has its own reason to stay skipped', () => {
    const free = row('DEAL:3', { kind: 'RESULT', settles: { row_ticket: 'DEAL:2' }, choice: 'skip' })
    const typed = row('DEAL:4', { kind: 'RESULT', settles: { row_ticket: 'DEAL:2' }, twin: TWIN, choice: 'skip' })
    const rows = [row('DEAL:2', { twin: TWIN, link: LINK, choice: 'skip' }), free, typed]
    expect(picked(rows, choose(rows, defaultPicks(rows), 'DEAL:2', 'link'))).toEqual({ ticked: ['DEAL:3'], linked: ['DEAL:2'], with_plan: [] })
  })

  /** 5L-B2. "Not an add" is a correction of a card being written: it says nothing of a row he skips or links. */
  it('sends "not an add" only for an add row that is being written', () => {
    const ADD = { leg_index: 2, began_broker_time: '2026-10-06T11:00:00' }
    const rows = [row('DEAL:1'), row('DEAL:2', { add: ADD }), row('DEAL:3', { add: ADD, twin: TWIN, link: LINK, choice: 'skip' })]
    const refused = new Set(['DEAL:1', 'DEAL:2', 'DEAL:3'])
    expect(notAddsOf(rows, defaultPicks(rows), new Set())).toEqual([])
    expect(notAddsOf(rows, defaultPicks(rows), refused)).toEqual(['DEAL:2'])
    expect(notAddsOf(rows, choose(rows, defaultPicks(rows), 'DEAL:3', 'link'), refused)).toEqual(['DEAL:2'])
    expect(notAddsOf(rows, choose(rows, defaultPicks(rows), 'DEAL:3', 'write'), refused)).toEqual(['DEAL:2', 'DEAL:3'])
    expect(notAddsOf(rows, choose(rows, defaultPicks(rows), 'DEAL:2', 'skip'), refused)).toEqual([])
  })

  /**
   * 5L-B (D-422). The leg each tick says is the leg the apply writes — both read `legsAfter`. Four legs of one pyramid
   * and a lone trade of another: with the second refused, the third and fourth close up to 2 and 3.
   */
  it('renumbers the legs after a refused add, in its own pyramid only, and never around a refused row that is skipped', () => {
    const leg = (number: number, pyramid = 'DEAL:1') => row(`DEAL:${String(number)}`, {
      columns: { occurred_at: '2026-10-06T12:00:00+03:30', pyramid_id: pyramid, leg_index: number },
      add: number === 1 ? null : { leg_index: number, began_broker_time: '2026-10-06T11:00:00' },
    })
    const other = row('DEAL:9', { columns: { occurred_at: '2026-10-06T12:00:00+03:30', pyramid_id: 'DEAL:9', leg_index: 1 } })
    const unknown = row('DEAL:8')
    const rows = [leg(1), leg(2), leg(3), leg(4), other, unknown]
    const numbers = (refused: string[]) => [...legsAfter(rows, refused)].map(([ticket, at]) => [ticket, at.pyramid_id, at.leg_index])

    expect(numbers([])).toEqual([['DEAL:1', 'DEAL:1', 1], ['DEAL:2', 'DEAL:1', 2], ['DEAL:3', 'DEAL:1', 3], ['DEAL:4', 'DEAL:1', 4], ['DEAL:9', 'DEAL:9', 1]])
    expect(numbers(['DEAL:2'])).toEqual([['DEAL:1', 'DEAL:1', 1], ['DEAL:2', 'DEAL:2', 1], ['DEAL:3', 'DEAL:1', 2], ['DEAL:4', 'DEAL:1', 3], ['DEAL:9', 'DEAL:9', 1]])
    expect(numbers(['DEAL:2', 'DEAL:4']).slice(2, 4)).toEqual([['DEAL:3', 'DEAL:1', 2], ['DEAL:4', 'DEAL:4', 1]])
    // A first leg is never an add, so naming it refuses nothing; and what the panel sends leaves a skipped row out.
    expect(numbers(['DEAL:1'])).toEqual(numbers([]))
    const skipped = choose(rows, defaultPicks(rows), 'DEAL:2', 'skip')
    expect(legsAfter(rows, notAddsOf(rows, skipped, new Set(['DEAL:2']))).get('DEAL:3')).toEqual({ pyramid_id: 'DEAL:1', leg_index: 3 })
  })
})
