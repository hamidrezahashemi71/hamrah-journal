import { describe, expect, it } from 'vitest'

import { deal } from '../../shared/live-guard/test-facts.ts'
import type { DayOrder, OrdersRead } from '../../shared/schemas/day-order.ts'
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
  order_ticket: 'ORDER:385816903', updated_at: ENDED_AT, id: 'ord00001', login: 53_270_668, doubt: null, settled_by: null, settled_at: null, ...more,
})
const read = (dealsAtMs: number | null, orders: readonly number[] = [], ordersRead?: OrdersRead) =>
  ({ deals: orders.map((n) => deal({ entry: 'IN', order: n })), dealsAtMs, ...(ordersRead === undefined ? {} : { ordersRead }) })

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

/**
 * **S7 after "not placed" — pure on the read itself** (EXEC-SENT-1, D-1102; data-integrity-reviewer B1, Q2 = A). The passes
 * run before the guard's read each tick, so a read holding the order's mark may be up to 5 s old before any pass turns
 * the row over: S7 must refuse on that read alone. Red-proof, this file alone (the plan's §7.3, 6): `markFreeAfter`
 * without its mark test — the B1 case went red.
 */
describe('S7 after a doubt settled not placed', () => {
  const SETTLED_AT = '2026-10-12T09:10:00.000Z'
  const decided = Date.parse(SETTLED_AT)
  const notPlaced = order('REFUSED', {
    id: 'wrns80gb', refusal: 'SEND_FAILED', retcode: 10_031, order_ticket: null, doubt: 'SEND_FAILED', settled_by: 'OWNER', settled_at: SETTLED_AT, updated_at: SETTLED_AT,
  })
  const mine: DayOrder = {
    ticket: 'ORDER:405771851', symbol: 'XAUUSD', placed_type: 'BUY_LIMIT', direction: 'LONG', state: 'PLACED', setup_unix: 1_791_300_000, done_unix: null,
    position_id: null, volume_lots_hundredths: 10, price_scale: 100, entry_scaled: 361_760, stop_scaled: null, target_scaled: null, magic: 26_102_201, comment: 'H#wrns80gb',
  }
  const theirs: DayOrder = { ...mine, ticket: 'ORDER:405770001', magic: 0, comment: '' }
  const ordersRead = (orders: readonly DayOrder[], more: Partial<OrdersRead> = {}): OrdersRead => ({ login: 53_270_668, orders, refused: 0, connected: true, ...more })

  it('waits for a read after the decision — none, one of its very moment, or one the executor nulled, is `settle-read`', () => {
    expect(ownOrdersOfJudged([notPlaced], null)).toEqual({ pass: false, reason: { key: 'settle-read' } })
    expect(ownOrdersOfJudged([notPlaced], read(decided, [], ordersRead([theirs])))).toEqual({ pass: false, reason: { key: 'settle-read' } })
    expect(ownOrdersOfJudged([notPlaced], read(null))).toEqual({ pass: false, reason: { key: 'settle-read' } })
  })

  it('B1: a read after it that holds the order’s mark refuses the send, though no pass has seen that read', () => {
    expect(ownOrdersOfJudged([notPlaced], read(decided + 5_000, [], ordersRead([theirs, mine])))).toEqual({ pass: false, reason: { key: 'settle-read' } })
  })

  it('a read after it, whole, connected and free of the mark, sends it again — «گذاشته نشد»', () => {
    expect(ownOrdersOfJudged([notPlaced], read(decided + 5_000, [], ordersRead([theirs])))).toEqual({ pass: true, reason: { key: 'resend', last: 'NOT_PLACED' } })
    expect(ownOrdersOfJudged([notPlaced], read(decided + 5_000, [], ordersRead([theirs], { connected: false }))).reason).toEqual({ key: 'settle-read' })
  })

  it('with no orders handed on — the guard before EXEC-SENT-1’s session 2 — any read after it frees it (N4)', () => {
    expect(ownOrdersOfJudged([notPlaced], read(decided + 1))).toEqual({ pass: true, reason: { key: 'resend', last: 'NOT_PLACED' } })
  })

  it('changes nothing for a row nobody settled: what S7 said before, it says still', () => {
    expect(ownOrdersOfJudged([order('REFUSED', { refusal: 'NO_SL', order_ticket: null })], read(decided - 1, [], ordersRead([mine])))).toEqual({ pass: true, reason: { key: 'resend', last: 'REFUSED' } })
    expect(ownOrdersOfJudged([order('REFUSED', { refusal: 'SEND_FAILED', retcode: 10_031, order_ticket: null })], null)).toEqual({ pass: false, reason: { key: 'plan-unknown', order: 'ord00001', refusal: 'SEND_FAILED', retcode: 10_031, look: null } })
  })
})
