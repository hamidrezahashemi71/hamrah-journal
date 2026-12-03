import { describe, expect, it } from 'vitest'

import { CHART_LEVELS_CEILING, ChartLevelsWriteSchema, type ChartLevelRow, type ChartLevelsWrite } from '../../../shared/schemas/chart-level.ts'
import { judgeLevelWrite, type LevelWriteFacts } from './set.ts'

/**
 * **One write of his levels, judged** (CHART-1, the plan's §2.1; D-1129) — the pure rule, with the rows as arguments: new,
 * changed, removed, revived; each operation idempotent; one miss refuses everything; the ceiling over what the file will
 * carry; a clock stepped back never stamps a row before its creation. The transaction and the table's own refusals are
 * `level-routes.integration.test.ts`'s. Red-proofs, against this file alone: the clamp dropped — "a clock stepped back"
 * red; un-keeping an earlier day's row leaving it live — "un-keeping" red; the ceiling counted on adds alone — "a revive
 * past the ceiling" red.
 */
const ACCOUNT = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const TODAY = '2026-11-25'
const NOW = '2026-11-25T08:00:00.000Z'
const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const row = (n: number, extra: Partial<ChartLevelRow> = {}): ChartLevelRow => ({
  id: id(n), account_id: ACCOUNT, symbol: 'GOLD', day: TODAY, price_scaled: 364_050 + n, upper_scaled: null, price_scale: 100, label: `level ${String(n)}`,
  kind: null, kept: 0, source_card_id: null, position: n, created_at: '2026-11-25T07:00:00.000Z', updated_at: '2026-11-25T07:00:00.000Z', removed_at: null, ...extra,
})
const write = (over: Partial<Record<keyof ChartLevelsWrite, unknown>>): ChartLevelsWrite => ChartLevelsWriteSchema.parse({ symbol: 'GOLD', day: TODAY, ...over })
const add = (n: number, extra: Record<string, unknown> = {}) => ({ id: id(n), price_scaled: 364_050 + n, upper_scaled: null, price_scale: 100, label: `level ${String(n)}`, ...extra })
const facts = (rows: readonly ChartLevelRow[], extra: Partial<LevelWriteFacts> = {}): LevelWriteFacts => ({
  accountId: ACCOUNT, symbol: 'GOLD', today: TODAY, priceScale: 100, now: NOW, named: rows,
  onFile: rows.filter((one) => one.removed_at === null && (one.day === TODAY || one.kept === 1)), nextPosition: rows.length, ...extra,
})
const judged = (w: ChartLevelsWrite, f: LevelWriteFacts) => {
  const result = judgeLevelWrite(w, f)
  if ('refused' in result) throw new Error(`refused: ${JSON.stringify(result)}`)
  return result
}

describe('a new level', () => {
  it('is today’s, after every row of the symbol, at the write’s instant — a zone a zone, a line none, unless he chose', () => {
    const result = judged(write({ add: [add(1), add(2, { upper_scaled: 365_000 }), add(3, { kind: 'SUPPORT' })] }), facts([], { nextPosition: 7 }))
    expect(result.updates).toEqual([])
    expect(result.inserts.map((one) => [one.position, one.kind, one.day, one.created_at, one.updated_at, one.kept, one.removed_at, one.source_card_id])).toEqual([
      [7, null, TODAY, NOW, NOW, 0, null, null], [8, 'ZONE', TODAY, NOW, NOW, 0, null, null], [9, 'SUPPORT', TODAY, NOW, NOW, 0, null, null],
    ])
  })

  it('sent again is nothing — removed since, or of another kind now, it stays as it is (a retry never revives)', () => {
    const removed = row(1, { removed_at: '2026-11-25T07:30:00.000Z', kind: 'NOTE' })
    expect(judged(write({ add: [add(1)] }), facts([removed]))).toEqual({ inserts: [], updates: [] })
  })

  it('is refused when its id holds other words, or is another account’s, symbol’s or day’s', () => {
    expect(judgeLevelWrite(write({ add: [add(1, { label: 'other words' })] }), facts([row(1)]))).toEqual({ refused: 'ID_TAKEN', id: id(1) })
    expect(judgeLevelWrite(write({ add: [add(1)] }), facts([row(1, { account_id: OTHER })]))).toEqual({ refused: 'MISS', id: id(1) })
    expect(judgeLevelWrite(write({ add: [add(1)] }), facts([row(1, { symbol: 'SILVER' })]))).toEqual({ refused: 'MISS', id: id(1) })
    expect(judgeLevelWrite(write({ add: [add(1)] }), facts([row(1, { day: '2026-11-24', kept: 1 })]))).toEqual({ refused: 'MISS', id: id(1) })
  })

  it('is refused at a scale its instrument no longer has — never drawn ten times off', () => {
    expect(judgeLevelWrite(write({ add: [add(1, { price_scale: 1000, price_scaled: 3_640_501 })] }), facts([]))).toEqual({ refused: 'SCALE', price_scale: 100 })
  })
})

describe('a change, a removal, a revival', () => {
  it('changes a row’s kind and keep — and the same change again is nothing', () => {
    const result = judged(write({ change: [{ id: id(1), kind: 'RESISTANCE', kept: true }] }), facts([row(1)]))
    expect(result.updates).toEqual([{ ...row(1), kind: 'RESISTANCE', kept: 1, updated_at: NOW, removed_at: null }])
    expect(judged(write({ change: [{ id: id(1), kind: 'RESISTANCE', kept: true }] }), facts([row(1, { kind: 'RESISTANCE', kept: 1 })])).updates).toEqual([])
    expect(judged(write({ change: [{ id: id(1), kind: null }] }), facts([row(1, { kind: 'ZONE' })])).updates[0]?.kind).toBeNull()
  })

  it('un-keeping a row of an earlier day removes it in the same write — else it would be live, undrawn and unlisted', () => {
    const kept = row(1, { day: '2026-11-20', kept: 1 })
    expect(judged(write({ change: [{ id: id(1), kept: false }] }), facts([kept])).updates).toEqual([{ ...kept, kept: 0, updated_at: NOW, removed_at: NOW }])
    expect(judged(write({ change: [{ id: id(2), kept: false }] }), facts([row(2, { kept: 1 })])).updates[0]?.removed_at).toBeNull()
  })

  it('the same un-keep sent again — its answer lost — is nothing, never a refusal; a kind change of the row it removed is a miss', () => {
    const unkept = row(1, { day: '2026-11-20', kept: 0, updated_at: NOW, removed_at: NOW })
    expect(judged(write({ change: [{ id: id(1), kept: false }] }), facts([unkept]))).toEqual({ inserts: [], updates: [] })
    expect(judgeLevelWrite(write({ change: [{ id: id(1), kind: 'NOTE', kept: false }] }), facts([unkept]))).toEqual({ refused: 'MISS', id: id(1) })
  })

  it('acts only on what the file carries: a change or a removal of an earlier day’s unkept row is a miss', () => {
    const gone = row(1, { day: '2026-11-24' })
    expect(judgeLevelWrite(write({ change: [{ id: id(1), kept: true }] }), facts([gone]))).toEqual({ refused: 'MISS', id: id(1) })
    expect(judgeLevelWrite(write({ remove: [id(1)] }), facts([gone]))).toEqual({ refused: 'MISS', id: id(1) })
    expect(judgeLevelWrite(write({ change: [{ id: id(2), kind: 'NOTE' }] }), facts([row(2, { removed_at: NOW })]))).toEqual({ refused: 'MISS', id: id(2) })
  })

  it('removes, and a removal again is nothing — its instant never moved', () => {
    expect(judged(write({ remove: [id(1)] }), facts([row(1)])).updates).toEqual([{ ...row(1), updated_at: NOW, removed_at: NOW }])
    expect(judged(write({ remove: [id(1)] }), facts([row(1, { removed_at: '2026-11-25T07:30:00.000Z' })])).updates).toEqual([])
  })

  it('revives a row of today or a kept one; a live row again is nothing; an earlier day’s unkept row never', () => {
    const removed = row(1, { removed_at: '2026-11-25T07:30:00.000Z' })
    expect(judged(write({ revive: [id(1)] }), facts([removed])).updates).toEqual([{ ...removed, updated_at: NOW, removed_at: null }])
    expect(judged(write({ revive: [id(2)] }), facts([row(2, { day: '2026-11-20', kept: 1, removed_at: NOW })])).updates[0]?.removed_at).toBeNull()
    expect(judged(write({ revive: [id(3)] }), facts([row(3)])).updates).toEqual([])
    expect(judgeLevelWrite(write({ revive: [id(4)] }), facts([row(4, { day: '2026-11-24', removed_at: NOW })]))).toEqual({ refused: 'MISS', id: id(4) })
  })

  it('a clock stepped back: a change, a removal and a revival are stamped at the row’s own creation, never before it', () => {
    const late = '2026-11-25T09:00:00.000Z' // drawn "after" the write's instant: the clock went back since
    const back = facts([row(1, { created_at: late, updated_at: late }), row(2, { created_at: late, updated_at: late }), row(3, { created_at: late, updated_at: late, removed_at: late })])
    const result = judged(write({ change: [{ id: id(1), kept: true }], remove: [id(2)], revive: [id(3)] }), back)
    expect(result.updates.map((one) => [one.id, one.updated_at, one.removed_at])).toEqual([[id(1), late, null], [id(2), late, late], [id(3), late, null]])
  })
})

describe('the write as a whole', () => {
  it('refuses one id twice — in one list or in two', () => {
    expect(judgeLevelWrite(write({ remove: [id(1), id(1)] }), facts([row(1)]))).toEqual({ refused: 'DUPLICATE_ID', id: id(1) })
    expect(judgeLevelWrite(write({ remove: [id(1)], revive: [id(1)] }), facts([row(1)]))).toEqual({ refused: 'DUPLICATE_ID', id: id(1) })
  })

  it('refuses whole on one miss, however much else it held', () => {
    expect(judgeLevelWrite(write({ add: [add(5)], remove: [id(1), id(9)] }), facts([row(1)]))).toEqual({ refused: 'MISS', id: id(9) })
  })

  it('counts the ceiling over what the file will carry: the 41st refused, a swap at the ceiling allowed, a removal always', () => {
    const full = Array.from({ length: CHART_LEVELS_CEILING }, (_, at) => row(at + 1))
    expect(judgeLevelWrite(write({ add: [add(100)] }), facts(full))).toEqual({ refused: 'TOO_MANY', max: CHART_LEVELS_CEILING })
    expect(judged(write({ add: [add(100)], remove: [id(1)] }), facts(full)).inserts).toHaveLength(1)
    const over = [...full, row(41)] // a file past the ceiling (a restore): taking away is never refused
    expect(judged(write({ remove: [id(2)] }), facts(over)).updates).toHaveLength(1)
  })

  it('a revive past the ceiling is refused as an add would be', () => {
    const full = Array.from({ length: CHART_LEVELS_CEILING }, (_, at) => row(at + 1))
    const removed = row(50, { removed_at: '2026-11-25T07:30:00.000Z' })
    expect(judgeLevelWrite(write({ revive: [id(50)] }), facts([...full, removed]))).toEqual({ refused: 'TOO_MANY', max: CHART_LEVELS_CEILING })
  })

  it('takes no position, no instant and no day from the client', () => {
    expect(ChartLevelsWriteSchema.safeParse({ symbol: 'GOLD', day: TODAY, add: [{ ...add(1), position: 0 }] }).success).toBe(false)
    expect(ChartLevelsWriteSchema.safeParse({ symbol: 'GOLD', day: TODAY, change: [{ id: id(1), label: 'new words' }] }).success).toBe(false)
    expect(ChartLevelsWriteSchema.safeParse({ symbol: 'GOLD', day: TODAY, change: [{ id: id(1) }] }).success).toBe(false)
  })
})
