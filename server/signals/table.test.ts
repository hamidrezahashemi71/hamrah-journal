import { describe, expect, it } from 'vitest'

import type { SignalHistoryRow } from '../../shared/schemas/signal-history.ts'
import type { Signal } from '../../shared/schemas/signal.ts'
import { localHourOf, shadowTableOf, structureOf, type TableRow } from './table.ts'

/**
 * **The table by structure, taken beside not taken** (SIG-HIST-1 item 4, D-1078), on lines built by hand. The expectancy
 * itself is `expectancyOf`'s (`server/domain/stats/expectancy.test.ts`); this holds what goes into it and what stays apart.
 */
let next = 0
const id = (): string => `00000000-0000-4000-8000-${String((next += 1)).padStart(12, '0')}`
function row(context: Signal['context_in_force'], verdict: SignalHistoryRow['verdict'], action: SignalHistoryRow['action'], extra: Partial<Signal> = {}): TableRow {
  const signal: Signal = {
    id: id(), account_id: '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803', symbol: 'XAUUSD', signal_time: Date.UTC(2026, 10, 18, 10, 40) / 1000, broker_day: '2026-11-18',
    side: context === 'DOWN' ? 'SHORT' : 'LONG', e1_scaled: context === 'DOWN' ? 400_000 : 400_065, sl_scaled: context === 'DOWN' ? 400_900 : 399_847,
    tp_scaled: context === 'DOWN' ? 398_200 : 400_502, atr_scaled: 150, price_scale: 100, broker_offset_minutes: 120, context_in_force: context,
    news_blocked: 0, status: 'SHADOW', detected_at: '2026-11-18T13:32:05+03:30', ...extra,
  }
  return { signal, line: { signal_id: signal.id, verdict, action, plan_card_id: null, trade_card_id: null, real: { state: 'NONE' } } }
}
const walk = (outcome: 'TARGET' | 'STOP' | 'UNFILLED', r: number, day_rule: 'TAKEN' | 'CAPPED' = 'TAKEN'): SignalHistoryRow['verdict'] =>
  ({ state: 'JUDGED', outcome, day_rule, net_minor: r * 100, r_hundredths: r })

const ROWS: TableRow[] = [
  row('RANGE', walk('TARGET', 220), 'TAKEN'),
  row('RANGE', walk('STOP', -100), 'LET_PASS'),
  row('RANGE', walk('STOP', -100, 'CAPPED'), 'PLAN_MADE'),
  row('RANGE', walk('UNFILLED', 0), 'LET_PASS'),
  row('UP', walk('TARGET', 220), 'SENT_UNFILLED'),
  row('NONE', { state: 'NOT_JUDGED' }, 'UNKNOWN'),
]

describe('by structure, then all', () => {
  it('counts each walk; taken | not taken each with the expectancy of its filled walks; the rest apart', () => {
    const { groups } = shadowTableOf(ROWS, {})
    expect(groups.map((group) => group.key)).toEqual(['WITH', 'RANGE', 'NONE', 'ALL'])
    const range = groups.find((group) => group.key === 'RANGE')
    expect(range).toMatchObject({ signals: 4, counts: { TARGET: 1, STOP: 2, BE: 0, TIME: 0, UNFILLED: 1 }, not_judged: 0, rule_would_not: 1, action_unknown: 0 })
    // Not taken: two stops and an unfilled limit — the mean of the two stops, the unfilled never a 0 in it.
    expect(range?.not_taken).toMatchObject({ n: 3, expectancy: { n: 2, net_minor: -10_000, r_hundredths: -100 } })
    expect(range?.taken).toMatchObject({ n: 1, expectancy: { n: 1, net_minor: 22_000, r_hundredths: 220 } })
    expect(groups.find((group) => group.key === 'NONE')).toMatchObject({ signals: 1, not_judged: 1, action_unknown: 1, taken: { n: 0, expectancy: null }, not_taken: { n: 0, expectancy: null } })
    expect(groups.at(-1)).toMatchObject({ key: 'ALL', signals: 6, counts: { TARGET: 2, STOP: 2, UNFILLED: 1 }, not_judged: 1 })
  })

  it('UP and DOWN are one structure, with the trend; nothing at all is no row', () => {
    expect(structureOf({ context_in_force: 'DOWN' })).toBe('WITH')
    expect(shadowTableOf([], {}).groups).toEqual([])
  })
})

describe('the filters', () => {
  it('side, structure, his hour and what he did narrow the rows; the hours offered are the range\'s, before any filter', () => {
    const late = row('RANGE', walk('TARGET', 220), 'TAKEN', { signal_time: Date.UTC(2026, 10, 18, 14, 40) / 1000 })
    const rows = [...ROWS, late]
    const all = shadowTableOf(rows, {})
    expect(all.hours).toEqual([...new Set([localHourOf(ROWS[0]?.signal as Signal), localHourOf(late.signal)])].sort((a, b) => a - b))
    expect(shadowTableOf(rows, { action: 'TAKEN' }).groups.at(-1)?.signals).toBe(2)
    expect(shadowTableOf(rows, { structure: 'WITH' }).groups.map((group) => group.key)).toEqual(['WITH', 'ALL'])
    expect(shadowTableOf(rows, { side: 'SHORT' }).groups).toEqual([])
    const hour = shadowTableOf(rows, { hour: localHourOf(late.signal) })
    expect(hour.groups.at(-1)?.signals).toBe(1)
    expect(hour.hours).toEqual(all.hours)
  })
})
