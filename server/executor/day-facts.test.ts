import { describe, expect, it } from 'vitest'

import { deal } from '../../shared/live-guard/test-facts.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { dealtOfJudged, ownOrdersOfJudged } from './day-facts.ts'

/**
 * **The deals read's own moment, and S7 on it** (DEALS-1, D-1048) — pure. The guard keeps a deals read until something
 * happens while it judges every tick, so "a read made after this order's end" is the read's moment, never the
 * judging's; and S7 trusts an end MetaTrader held only on a read made strictly after it (D-718: the EA answers REMOVED
 * from the order's state, never from a part fill made while it was off).
 *
 * Red-proofs, this file alone: `dealtOfJudged` handing the judging's `atMs` — "the read's own moment" red; S7's instant
 * taken out — "an end MetaTrader held" red; `<` for `<=` — "its very moment" red.
 */
const ENDED_AT = '2026-10-12T09:00:05.000Z'
const ended = Date.parse(ENDED_AT)
type Row = Parameters<typeof ownOrdersOfJudged>[0][number]
const order = (status: ExecutorOrder['status'], more: Partial<Row> = {}): Row => ({
  status, refusal: null, retcode: null, cancel_id: null, expires_broker: '2026-10-12T13:00:00', created_at: '2026-10-12T08:00:00.000Z',
  order_ticket: 'ORDER:385816903', updated_at: ENDED_AT, ...more,
})
const read = (dealsAtMs: number | null, orders: readonly number[] = []) => ({ deals: orders.map((n) => deal({ entry: 'IN', order: n })), dealsAtMs })

describe('the deals a judging lends', () => {
  it('carry the read’s own moment, never the judging’s', () => {
    const judged = { ...read(ended - 60_000, [385_816_903]), atMs: ended + 4_000 }
    expect(dealtOfJudged(judged)).toEqual({ tickets: new Set(['ORDER:385816903']), dealsAtMs: ended - 60_000 })
  })

  it('are not known with no read — never an empty set standing for "none"', () => {
    expect(dealtOfJudged(read(null))).toBeNull()
    expect(dealtOfJudged(null)).toBeNull()
  })
})

describe('S7 on the read’s moment', () => {
  it('an end MetaTrader held frees the plan only on a read made after it', () => {
    expect(ownOrdersOfJudged([order('REMOVED')], read(ended + 1))).toEqual({ pass: true, reason: { key: 'resend', last: 'REMOVED' } })
    expect(ownOrdersOfJudged([order('EXPIRED')], read(ended - 1))).toEqual({ pass: false, reason: { key: 'no-facts' } })
    expect(ownOrdersOfJudged([order('EXPIRED')], read(null))).toEqual({ pass: false, reason: { key: 'no-facts' } })
    expect(ownOrdersOfJudged([order('EXPIRED')], null)).toEqual({ pass: false, reason: { key: 'no-facts' } })
  })

  it('a read of its very moment cannot vouch for it (the simulator’s clock steps in whole minutes)', () => {
    expect(ownOrdersOfJudged([order('REMOVED')], read(ended))).toEqual({ pass: false, reason: { key: 'no-facts' } })
  })

  it('every end MetaTrader held is judged, not only the newest', () => {
    const older = order('EXPIRED', { order_ticket: 'ORDER:385816901', updated_at: '2026-10-12T09:30:00.000Z', created_at: '2026-10-12T07:00:00.000Z' })
    expect(ownOrdersOfJudged([order('REMOVED'), older], read(ended + 1)).reason).toEqual({ key: 'no-facts' })
  })

  it('a deal of the order is a fill, whatever the moment; what ownOrdersOf refuses stays refused', () => {
    expect(ownOrdersOfJudged([order('REMOVED')], read(ended + 1, [385_816_903])).reason).toEqual({ key: 'plan-filled' })
    expect(ownOrdersOfJudged([order('PLACED', { updated_at: '2026-10-12T08:00:01.000Z' })], read(null)).reason).toEqual({ key: 'plan-live', expires_broker: '2026-10-12T13:00:00' })
  })

  it('needs no read where nothing was ever in MetaTrader: refusals only, or no order', () => {
    expect(ownOrdersOfJudged([order('REFUSED', { refusal: 'NO_SL', order_ticket: null })], null)).toEqual({ pass: true, reason: { key: 'resend', last: 'REFUSED' } })
    expect(ownOrdersOfJudged([], null)).toEqual({ pass: true, reason: { key: 'no-live' } })
  })
})
