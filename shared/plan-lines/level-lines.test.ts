import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import type { ExecutorOrder } from '../schemas/executor-order.ts'
import { planLinesText, planRowsOf } from './file.ts'
import { levelLineRowsOf, orderInMetaTraderOf, type LevelLinePlan } from './level-lines.ts'

/**
 * **A plan's two level lines, by the one definition of "may be in MetaTrader"** (CHART-1, D-1128; the plan's §2.2,
 * data-integrity-reviewer's MAJOR 6) — the order: live first (a SENT one inside its window only), then the latest; C at its
 * price condition, I at the plan's invalidation while the order or an open trade holds. And the plans file with C and I,
 * byte for byte against `indicator/tests/fixtures/` (indicator 1.03 parses them — session 2).
 */
const NOW = Date.parse('2026-11-25T08:00:00.000Z')
type Order = Pick<ExecutorOrder, 'id' | 'status' | 'created_at' | 'expires_at' | 'cancel_price'>
const order = (id: string, status: ExecutorOrder['status'], created: string, extra: Partial<Order> = {}): Order => ({
  id, status, created_at: created, expires_at: '2026-11-25T20:00:00.000Z', cancel_price: '4103.50', ...extra,
})
const PLAN: LevelLinePlan = {
  id: '00000000-0000-4000-8000-00000000a001', occurred_at: '2026-11-25T10:42:00+03:30', direction: 'LONG', invalidation_level_scaled: 409_820, show_cancel: 1, show_invalidation: 1,
}

describe('the order that may be in MetaTrader', () => {
  it('is a PLACED order, or a SENT one inside its window \u2014 never one whose window has passed', () => {
    expect(orderInMetaTraderOf([order('a', 'PLACED', '2026-11-25T07:00:00.000Z', { expires_at: '2026-11-25T07:30:00.000Z' })], NOW)?.id).toBe('a')
    expect(orderInMetaTraderOf([order('b', 'SENT', '2026-11-25T07:59:00.000Z')], NOW)?.id).toBe('b')
    expect(orderInMetaTraderOf([order('c', 'SENT', '2026-11-24T07:00:00.000Z', { expires_at: '2026-11-24T20:00:00.000Z' })], NOW)).toBeNull()
  })

  it('is none for every other status \u2014 a doubt too, until it is settled into what MetaTrader shows (EXEC-SENT-1)', () => {
    for (const status of ['UNSENT', 'WOULD_PLACE', 'REFUSED', 'REMOVED', 'EXPIRED', 'FILLED'] as const) {
      expect(orderInMetaTraderOf([order('x', status, '2026-11-25T07:00:00.000Z')], NOW), status).toBeNull()
    }
  })

  it('during a replace is the newer live one; a refused replacement falls back to the old order', () => {
    const old = order('old', 'PLACED', '2026-11-25T07:00:00.000Z', { cancel_price: '4103.50' })
    expect(orderInMetaTraderOf([old, order('new', 'SENT', '2026-11-25T07:59:00.000Z', { cancel_price: '4104.00' })], NOW)?.id).toBe('new')
    expect(orderInMetaTraderOf([order('new', 'REFUSED', '2026-11-25T07:59:00.000Z'), old], NOW)?.id).toBe('old')
  })

  it('of two written in the same instant is the later id \u2014 one answer, whatever order they are read in', () => {
    const a = order('a', 'PLACED', '2026-11-25T07:00:00.000Z')
    const b = order('b', 'PLACED', '2026-11-25T07:00:00.000Z')
    expect(orderInMetaTraderOf([a, b], NOW)?.id).toBe('b')
    expect(orderInMetaTraderOf([b, a], NOW)?.id).toBe('b')
  })
})

describe('the C and I rows', () => {
  const live = order('o', 'PLACED', '2026-11-25T07:00:00.000Z')

  it('C at the order’s condition, copied as the ledger holds it; I at the invalidation at the scale', () => {
    expect(levelLineRowsOf(PLAN, live, false, 100)).toEqual([
      { plan_id: PLAN.id, label: 'LONG 10:42', side: 'LONG', kind: 'C', price: '4103.50', source: 'field' },
      { plan_id: PLAN.id, label: 'LONG 10:42', side: 'LONG', kind: 'I', price: '4098.20', source: 'field' },
    ])
  })

  it('C only with an order that may be in MetaTrader and has a condition; I with that order or an open trade', () => {
    expect(levelLineRowsOf(PLAN, null, false, 100)).toEqual([])
    expect(levelLineRowsOf(PLAN, null, true, 100).map((row) => row.kind)).toEqual(['I'])
    expect(levelLineRowsOf(PLAN, { ...live, cancel_price: null }, false, 100).map((row) => row.kind)).toEqual(['I'])
  })

  it('each only while switched on \u2014 never gated on the plan’s three price lines', () => {
    expect(levelLineRowsOf({ ...PLAN, show_cancel: 0 }, live, true, 100).map((row) => row.kind)).toEqual(['I'])
    expect(levelLineRowsOf({ ...PLAN, show_invalidation: 0 }, live, true, 100).map((row) => row.kind)).toEqual(['C'])
    expect(levelLineRowsOf({ ...PLAN, invalidation_level_scaled: null }, live, true, 100).map((row) => row.kind)).toEqual(['C'])
  })
})

describe('the plans file with C and I', () => {
  it('is the plan’s five rows byte for byte \u2014 E, S, T, then C and I', () => {
    const card = { ...PLAN, entry_price_scaled: 410_705, stop_price_scaled: 410_000, target_price_scaled: 412_010, body: '' }
    const rows = [...planRowsOf(card, 100), ...levelLineRowsOf(PLAN, order('o', 'PLACED', '2026-11-25T07:00:00.000Z'), false, 100)]
    const text = planLinesText({ login: 96_440, symbol: 'XAUUSD', brokerDay: '2026-11-25', rows })
    const expected = fs.readFileSync(fileURLToPath(new URL('../../indicator/tests/fixtures/plans_96440_XAUUSD_ci.csv', import.meta.url)))
    expect(Buffer.from(text, 'latin1').equals(expected)).toBe(true)
  })
})
