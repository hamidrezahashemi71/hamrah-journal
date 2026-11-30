import { describe, expect, it } from 'vitest'

import { deal } from '../live-guard/test-facts.ts'
import type { DayOrder, OrdersRead } from '../schemas/day-order.ts'
import type { Deal } from '../schemas/deal.ts'
import { candidateOf, followedEndOf, isDoubt, markFreeAfter, markOf, markSeen, NAMED_LEAD_SECONDS, SETTLE_ABSENT_AFTER_MS, settleVerdictOf, type SettleFacts, type SettleRead } from './settle.ts'

/**
 * **The verdict table, row by row at its edges** (EXEC-SENT-1, the plan's §2.3 and §7.1; D-1102) — pure, so every row is
 * a case. The fixtures are his two «معلوم نیست» sends of 2026-11-24 (§1.2): `wrns80gb` (P-VY1FE, buy limit 0.10 @
 * 3617.60, written 13:05:14 broker, refused SEND_FAILED 10031 at 13:06:21, order 405771851, expired 13:57) and
 * `umb3jene` (P-942Y8, sell stop 0.11 @ 3626.80, order 405769028, filled 13:02:52). Broker = UTC + 2 on those days.
 *
 * Red-proofs, this file alone (the plan's §7.3, 1–5 and 6's half): V9 without its 60 s; V9 ignoring `connected`; V9 on a
 * read with an order refused; V9 without the belt; V3 taking another magic; `markFreeAfter` without its mark test.
 */
const brokerUnix = (wall: string): number => Date.UTC(Number(wall.slice(0, 4)), Number(wall.slice(5, 7)) - 1, Number(wall.slice(8, 10)),
  Number(wall.slice(11, 13)), Number(wall.slice(14, 16)), Number(wall.slice(17, 19))) / 1000
const MAGIC = 26_102_201
const REFUSED_AT = '2026-11-24T11:06:21.000Z' // 13:06:21 broker — the row's `updated_at`: the doubt's moment
const doubtMs = Date.parse(REFUSED_AT)

type Row = Parameters<typeof settleVerdictOf>[0]
const LOGIN = 53_270_668
const ROW: Row = { id: 'wrns80gb', login: LOGIN, status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, settled_by: null, updated_at: REFUSED_AT }

const order = (more: Partial<DayOrder> = {}): DayOrder => ({
  ticket: 'ORDER:405771851', symbol: 'XAUUSD', placed_type: 'BUY_LIMIT', direction: 'LONG', state: 'PLACED',
  setup_unix: brokerUnix('2026-11-24T13:05:15'), done_unix: null, position_id: null, volume_lots_hundredths: 10, price_scale: 100,
  entry_scaled: 361_760, stop_scaled: 360_960, target_scaled: 363_360, magic: MAGIC, comment: 'H#wrns80gb', ...more,
})
const handOrder = order({ ticket: 'ORDER:405770001', magic: 0, comment: '' })

const orders = (list: readonly DayOrder[], more: Partial<OrdersRead> = {}): OrdersRead => ({ login: LOGIN, orders: list, refused: 0, connected: true, ...more })
const read = (afterMs: number, list: readonly DayOrder[] = [handOrder], more: Partial<SettleRead> & { readonly ordersMore?: Partial<OrdersRead> } = {}): SettleRead => ({
  atMs: doubtMs + afterMs, orders: orders(list, more.ordersMore), deals: more.deals ?? [],
})
const REQUEST = { symbol: 'XAUUSD', side: 'BUY', lotsHundredths: 10, createdBrokerUnix: brokerUnix('2026-11-24T13:05:14') } as const
const FACTS: SettleFacts = { magic: MAGIC, request: REQUEST, heldElsewhere: new Map() }
const fill = (more: Partial<Deal> = {}): Deal => deal({ entry: 'IN', symbol: 'XAUUSD', deal_type: 'BUY', volume_lots_hundredths: 10, broker_time_unix: REQUEST.createdBrokerUnix + 30, ...more })

describe('a doubt, and the mark', () => {
  it('is a REFUSED that cannot rule out an order and that nobody settled', () => {
    expect(isDoubt(ROW)).toBe(true)
    expect(isDoubt({ ...ROW, settled_by: 'OWNER' })).toBe(false)
    expect(isDoubt({ ...ROW, retcode: 10_027 })).toBe(false) // «Algo Trading» off: a definite refusal
  })

  it('is the request’s comment and — when the heartbeat says it — the EA’s magic', () => {
    expect(markOf(order(), 'wrns80gb', MAGIC)).toBe(true)
    expect(markOf(order(), 'wrns80gb', null)).toBe(true)
    expect(markOf(order({ magic: 1 }), 'wrns80gb', MAGIC)).toBe(false)
    expect(markOf(order(), 'umb3jene', MAGIC)).toBe(false)
  })
})

describe('V1, V2 — no verdict without a read after the doubt that can be judged by the mark', () => {
  it('V1: no read, or one asked at or before the doubt — even one holding the mark', () => {
    expect(settleVerdictOf(ROW, null, FACTS)).toEqual({ verdict: 'none', why: 'unread' })
    expect(settleVerdictOf(ROW, read(0, [order()]), FACTS)).toEqual({ verdict: 'none', why: 'unread' })
    expect(settleVerdictOf(ROW, read(1, [order()]), FACTS).verdict).toBe('found')
  })

  it('V2: an older connector — no orders handed on, no `connected`, or an order without its two fields', () => {
    expect(settleVerdictOf(ROW, { atMs: doubtMs + 70_000, orders: null, deals: [] }, FACTS)).toEqual({ verdict: 'none', why: 'unmarked' })
    expect(settleVerdictOf(ROW, read(70_000, [], { ordersMore: { connected: null } }), FACTS)).toEqual({ verdict: 'none', why: 'unmarked' })
    const bare = Object.fromEntries(Object.entries(handOrder).filter(([key]) => key !== 'magic' && key !== 'comment')) as DayOrder
    expect(settleVerdictOf(ROW, read(70_000, [bare]), FACTS)).toEqual({ verdict: 'none', why: 'unmarked' })
  })
})

describe('a read of another login (D-1103)', () => {
  it('judges nothing: neither the mark it holds, nor its absence', () => {
    expect(settleVerdictOf(ROW, read(5_000, [order()], { ordersMore: { login: LOGIN + 1 } }), FACTS)).toEqual({ verdict: 'none', why: 'unread' })
    expect(settleVerdictOf(ROW, read(70_000, [], { ordersMore: { login: LOGIN + 1 } }), FACTS)).toEqual({ verdict: 'none', why: 'unread' })
  })
})

describe('V3–V6 — one order carries the mark: the row becomes what MetaTrader shows', () => {
  it('V3: active, nothing filled — PLACED, its ticket, no end', () => {
    expect(settleVerdictOf(ROW, read(5_000, [handOrder, order()]), FACTS))
      .toEqual({ verdict: 'found', status: 'PLACED', ticket: 'ORDER:405771851', position: null, endedBroker: null })
  })

  it('V4: a position — FILLED at its first deal’s broker moment, the part-filled active order too (N1)', () => {
    const deals = [fill({ order: 405_771_851, broker_time_unix: brokerUnix('2026-11-24T13:20:07') }), fill({ order: 405_771_851, broker_time_unix: brokerUnix('2026-11-24T13:19:59') })]
    const filled = { verdict: 'found', status: 'FILLED', ticket: 'ORDER:405771851', position: 'POSITION:405771851', endedBroker: '2026-11-24T13:19:59' }
    expect(settleVerdictOf(ROW, read(5_000, [order({ state: 'FILLED', done_unix: brokerUnix('2026-11-24T13:20:07'), position_id: 405_771_851 })], { deals }), FACTS)).toEqual(filled)
    expect(settleVerdictOf(ROW, read(5_000, [order({ state: 'PARTIAL', position_id: 405_771_851 })], { deals }), FACTS)).toEqual(filled)
    expect(settleVerdictOf(ROW, read(5_000, [order({ state: 'PLACED', position_id: 405_771_851 })], { deals }), FACTS)).toEqual(filled)
    // A position with no deal of the order in the read: no moment to name — V10.
    expect(settleVerdictOf(ROW, read(5_000, [order({ state: 'FILLED', position_id: 405_771_851 })]), FACTS)).toEqual({ verdict: 'none', why: 'looking' })
  })

  it('V5: EXPIRED at its done moment — his P-VY1FE, 13:57:00', () => {
    expect(settleVerdictOf(ROW, read(5_000, [order({ state: 'EXPIRED', done_unix: brokerUnix('2026-11-24T13:57:00') })]), FACTS))
      .toEqual({ verdict: 'found', status: 'EXPIRED', ticket: 'ORDER:405771851', position: null, endedBroker: '2026-11-24T13:57:00' })
  })

  it('V6: CANCELED or REJECTED — REMOVED at its done moment; a finished order with no done moment is V10', () => {
    for (const state of ['CANCELED', 'REJECTED'] as const) {
      expect(settleVerdictOf(ROW, read(5_000, [order({ state, done_unix: brokerUnix('2026-11-24T13:40:00') })]), FACTS))
        .toEqual({ verdict: 'found', status: 'REMOVED', ticket: 'ORDER:405771851', position: null, endedBroker: '2026-11-24T13:40:00' })
    }
    expect(settleVerdictOf(ROW, read(5_000, [order({ state: 'EXPIRED' })]), FACTS)).toEqual({ verdict: 'none', why: 'looking' })
  })

  it('his P-942Y8 heals FILLED from the history, its deal 67 s after the "refusal"', () => {
    const row = { ...ROW, id: 'umb3jene', updated_at: '2026-11-24T11:01:45.000Z' }
    const filledAt = brokerUnix('2026-11-24T13:02:52')
    const his = order({ ticket: 'ORDER:405769028', placed_type: 'SELL_STOP', direction: 'SHORT', state: 'FILLED', done_unix: filledAt, position_id: 405_769_028, volume_lots_hundredths: 11, comment: 'H#umb3jene' })
    expect(settleVerdictOf(row, { atMs: Date.parse('2026-11-26T08:00:00.000Z'), orders: orders([his]), deals: [fill({ order: 405_769_028, deal_type: 'SELL', volume_lots_hundredths: 11, broker_time_unix: filledAt })] }, FACTS))
      .toEqual({ verdict: 'found', status: 'FILLED', ticket: 'ORDER:405769028', position: 'POSITION:405769028', endedBroker: '2026-11-24T13:02:52' })
  })
})

describe('V7, V8 — a mark that cannot be taken', () => {
  it('V7: the marked order is another live card’s own ticket — said, never two claimants (M5)', () => {
    const facts = { ...FACTS, heldElsewhere: new Map([['ORDER:405771851', 'P-HAND1']]) }
    expect(settleVerdictOf(ROW, read(5_000, [order()]), facts)).toEqual({ verdict: 'held', ticket: 'ORDER:405771851', card: 'P-HAND1' })
  })

  it('V8: two orders carry the comment, or the comment comes with another magic — none; with no heartbeat the comment alone', () => {
    expect(settleVerdictOf(ROW, read(5_000, [order(), order({ ticket: 'ORDER:405771852' })]), FACTS)).toEqual({ verdict: 'none', why: 'looking' })
    expect(settleVerdictOf(ROW, read(5_000, [order({ magic: 777 })]), FACTS)).toEqual({ verdict: 'none', why: 'looking' })
    expect(settleVerdictOf(ROW, read(5_000, [order({ magic: null })]), FACTS)).toEqual({ verdict: 'none', why: 'looking' }) // a magic past 2^53
    expect(settleVerdictOf(ROW, read(5_000, [order({ magic: 777 })]), { ...FACTS, magic: null }).verdict).toBe('found')
  })
})

describe('V9, V10 — "not placed", the one verdict that frees a send', () => {
  const NOT_PLACED = { verdict: 'not-placed' }
  const LOOKING = { verdict: 'none', why: 'looking' }

  it('needs a read a minute after the doubt — 59 999 ms is too soon, 60 000 is enough', () => {
    expect(SETTLE_ABSENT_AFTER_MS).toBe(60_000)
    expect(settleVerdictOf(ROW, read(59_999), FACTS)).toEqual(LOOKING)
    expect(settleVerdictOf(ROW, read(60_000), FACTS)).toEqual(NOT_PLACED)
  })

  it('needs the read whole and connected, and the request’s numbers', () => {
    expect(settleVerdictOf(ROW, read(70_000, [handOrder], { ordersMore: { connected: false } }), FACTS)).toEqual(LOOKING)
    expect(settleVerdictOf(ROW, read(70_000, [handOrder], { ordersMore: { refused: 1 } }), FACTS)).toEqual(LOOKING)
    expect(settleVerdictOf(ROW, read(70_000), { ...FACTS, request: null })).toEqual(LOOKING)
    expect(settleVerdictOf(ROW, read(70_000, []), FACTS)).toEqual(NOT_PLACED) // an empty, whole, connected read
  })

  it('the belt: an opening deal of its symbol and side, of at most its lots, from 5 s before its writing, holds it back', () => {
    const at = (offset: number, more: Partial<Deal> = {}) => settleVerdictOf(ROW, read(70_000, [handOrder], { deals: [fill({ broker_time_unix: REQUEST.createdBrokerUnix + offset, ...more })] }), FACTS)
    expect(at(-5)).toEqual(LOOKING)
    expect(at(-6)).toEqual(NOT_PLACED)
    expect(at(30, { volume_lots_hundredths: 4 })).toEqual(LOOKING) // a part of its lots
    expect(at(30, { volume_lots_hundredths: 11 })).toEqual(NOT_PLACED) // more than it asked for: not its fill
    expect(at(30, { deal_type: 'SELL' })).toEqual(NOT_PLACED)
    expect(at(30, { symbol: 'US30' })).toEqual(NOT_PLACED)
    expect(at(30, { entry: 'OUT' })).toEqual(NOT_PLACED) // a closing deal opens nothing
  })
})

/**
 * Red-proofs, this file alone (D-1104): the login, the moment and the ticket each taken out of `followedEndOf`; a deal of
 * the order not read before its row; the latest deal for the first; an active order read as an end.
 */
describe('followedEndOf — an adopted order’s end, by its ticket (§2.4 item 3)', () => {
  const ADOPTED = { login: LOGIN, order_ticket: 'ORDER:405771851', updated_at: REFUSED_AT } as const
  const bare = (more: Partial<DayOrder>): DayOrder => Object.fromEntries(Object.entries(order(more)).filter(([key]) => key !== 'magic' && key !== 'comment')) as DayOrder
  const after = (list: readonly DayOrder[], more: Parameters<typeof read>[2] = {}): SettleRead => read(5_000, list, more)
  const done = brokerUnix('2026-11-24T13:57:00')
  const first = fill({ order: 405_771_851, position_id: 405_771_851, broker_time_unix: brokerUnix('2026-11-24T13:19:59') })
  const FILLED = { status: 'FILLED', position: 'POSITION:405771851', endedBroker: '2026-11-24T13:19:59' }

  it('EXPIRED, CANCELED and REJECTED at MetaTrader’s own moment — with no mark fields and on a partial read too', () => {
    expect(followedEndOf(ADOPTED, after([handOrder, order({ state: 'EXPIRED', done_unix: done })]))).toEqual({ status: 'EXPIRED', position: null, endedBroker: '2026-11-24T13:57:00' })
    for (const state of ['CANCELED', 'REJECTED'] as const) {
      expect(followedEndOf(ADOPTED, after([order({ state, done_unix: done })]))).toEqual({ status: 'REMOVED', position: null, endedBroker: '2026-11-24T13:57:00' })
    }
    expect(followedEndOf(ADOPTED, after([bare({ state: 'EXPIRED', done_unix: done })], { ordersMore: { refused: 1, connected: false } }))).toMatchObject({ status: 'EXPIRED' })
  })

  it('a deal naming it is a fill at its first deal — while its row still waits, after it expired in part, and with no row at all', () => {
    const later = fill({ order: 405_771_851, position_id: 405_771_851, broker_time_unix: brokerUnix('2026-11-24T13:20:07') })
    for (const list of [[order()], [order({ state: 'EXPIRED', done_unix: done })], [handOrder]]) expect(followedEndOf(ADOPTED, after(list, { deals: [later, first] }))).toEqual(FILLED)
    expect(followedEndOf(ADOPTED, after([order()], { deals: [fill({ order: 405_770_001 })] }))).toBeNull() // another order's deal
  })

  it('a position with no deal of it in the read names no moment: nothing yet', () => {
    expect(followedEndOf(ADOPTED, after([order({ state: 'FILLED', position_id: 405_771_851, done_unix: done })]))).toBeNull()
  })

  it('still waiting in any of its states, another order, or not in the read: an absence ends nothing', () => {
    for (const state of ['STARTED', 'PLACED', 'REQUEST_ADD', 'REQUEST_MODIFY', 'REQUEST_CANCEL'] as const) expect(followedEndOf(ADOPTED, after([order({ state })]))).toBeNull()
    expect(followedEndOf(ADOPTED, after([]))).toBeNull()
    expect(followedEndOf(ADOPTED, after([order({ ticket: 'ORDER:405771852', state: 'EXPIRED', done_unix: done })]))).toBeNull()
    expect(followedEndOf(ADOPTED, after([order({ state: 'EXPIRED' })]))).toBeNull() // an end with no moment
  })

  it('only from a read asked after the row last moved, of its own login, with its orders handed on', () => {
    const ended = [order({ state: 'EXPIRED', done_unix: done })]
    expect(followedEndOf(ADOPTED, read(0, ended))).toBeNull()
    expect(followedEndOf(ADOPTED, read(1, ended))).not.toBeNull()
    expect(followedEndOf(ADOPTED, null)).toBeNull()
    expect(followedEndOf(ADOPTED, after(ended, { ordersMore: { login: LOGIN + 1 } }))).toBeNull()
    expect(followedEndOf(ADOPTED, { atMs: doubtMs + 5_000, orders: null, deals: [first] })).toBeNull()
    expect(followedEndOf({ ...ADOPTED, order_ticket: null }, after(ended))).toBeNull()
  })
})

describe('markFreeAfter — S7 after "not placed" (B1, Q2 = A)', () => {
  const SETTLED_AT = '2026-11-24T11:08:00.000Z'
  const settled = { id: 'wrns80gb', login: LOGIN, settled_at: SETTLED_AT }
  const after = (ms: number, list: readonly DayOrder[] = [handOrder], more: Partial<OrdersRead> = {}): SettleRead =>
    ({ atMs: Date.parse(SETTLED_AT) + ms, orders: orders(list, more), deals: [] })

  it('frees only on a read asked strictly after the decision, whole, connected and without the mark', () => {
    expect(markFreeAfter(settled, null)).toBe(false)
    expect(markFreeAfter(settled, after(0))).toBe(false)
    expect(markFreeAfter(settled, after(1))).toBe(true)
    expect(markFreeAfter({ ...settled, settled_at: null }, after(1))).toBe(false)
  })

  it('a read holding the mark keeps it shut — of any magic — though no pass has seen that read yet (B1)', () => {
    expect(markFreeAfter(settled, after(5_000, [order()]))).toBe(false)
    expect(markFreeAfter(settled, after(5_000, [order({ magic: 777 })]))).toBe(false)
  })

  it('a read of another login cannot free it, whatever it holds — with no mark fields neither (D-1103)', () => {
    expect(markFreeAfter(settled, after(5_000, [handOrder], { login: LOGIN + 1 }))).toBe(false)
    expect(markFreeAfter(settled, after(5_000, [], { login: LOGIN + 1, connected: null }))).toBe(false)
  })

  it('a read not connected, or with an order refused, cannot free it', () => {
    expect(markFreeAfter(settled, after(5_000, [handOrder], { connected: false }))).toBe(false)
    expect(markFreeAfter(settled, after(5_000, [handOrder], { refused: 1 }))).toBe(false)
  })

  it('with no mark fields in the read it falls back to DEALS-1’s rule: any read after the decision (N4)', () => {
    expect(markFreeAfter(settled, { atMs: Date.parse(SETTLED_AT) + 1, orders: null, deals: [] })).toBe(true)
    expect(markFreeAfter(settled, after(1, [], { connected: null }))).toBe(true)
    expect(markFreeAfter(settled, { atMs: Date.parse(SETTLED_AT), orders: null, deals: [] })).toBe(false)
  })
})


/**
 * **The order he names** (D-1105) — on his send of 2026-11-24 13:05, its comment rewritten by the broker so that the journal's
 * own rule finds nothing. Each clause alone is `settle-owner.integration.test.ts`'s; here its edges. Red-proofs, this file
 * alone: the read at the doubt's very moment; a comment that only looks like a mark taken for one; another request's order.
 */
describe('his «در متاتریدر هست» — the order he names, as the read shows it', () => {
  const named = order({ comment: '' })
  const TICKET = 'ORDER:405771851'
  const taken = (read_: SettleRead | null, facts: SettleFacts = FACTS) => candidateOf(ROW, TICKET, read_, facts)

  it('is what the read shows of it: waiting, expired, filled at its first deal', () => {
    expect(taken(read(5_000, [handOrder, named]))).toEqual({ ticket: TICKET, status: 'PLACED', position: null, endedBroker: null })
    expect(taken(read(5_000, [{ ...named, state: 'EXPIRED', done_unix: brokerUnix('2026-11-24T13:57:00') }]))).toEqual({ ticket: TICKET, status: 'EXPIRED', position: null, endedBroker: '2026-11-24T13:57:00' })
    const filled = { ...named, state: 'FILLED', position_id: 405_771_851 } as const
    expect(taken(read(5_000, [filled], { deals: [fill({ order: 405_771_851, position_id: 405_771_851 })] }))).toMatchObject({ status: 'FILLED', position: 'POSITION:405771851' })
    expect(taken(read(5_000, [filled]))).toBeNull()
  })

  it('needs a read asked strictly after the doubt', () => {
    expect(taken(null)).toBeNull()
    expect(taken(read(0, [named]))).toBeNull()
    expect(taken(read(1, [named]))).not.toBeNull()
    expect(taken({ ...read(5_000, [named]), orders: null })).toBeNull()
  })

  it('is nobody else’s: a comment that is a request’s mark is that request’s; one that only looks like it is no mark', () => {
    expect(taken(read(5_000, [{ ...named, comment: 'H#umb3jene' }]))).toBeNull()
    for (const comment of ['H#umb3jen', 'H#umb3jene2', 'h#umb3jene', 'H#UMB3JENE', 'note']) expect(taken(read(5_000, [{ ...named, comment }]))).not.toBeNull()
    expect(taken(read(5_000, [named]), { ...FACTS, heldElsewhere: new Map([[TICKET, 'P-AAAAA']]) })).toBeNull()
  })

  it('with no heartbeat only its own mark is the executor’s; with one, the EA’s magic is — never a hand order’s', () => {
    expect(taken(read(5_000, [named]), { ...FACTS, magic: null })).toBeNull()
    expect(taken(read(5_000, [order()]), { ...FACTS, magic: null })).not.toBeNull()
    expect(taken(read(5_000, [order({ magic: 1 })]))).toBeNull()
    expect(taken(read(5_000, [{ ...named, magic: null }]))).toBeNull()
  })

  it('is never older than the request — by a minute, what the broker’s clock is measured to', () => {
    const setup = (before: number) => ({ ...named, setup_unix: REQUEST.createdBrokerUnix - before })
    expect(taken(read(5_000, [setup(NAMED_LEAD_SECONDS + 1)]))).toBeNull()
    expect(taken(read(5_000, [setup(NAMED_LEAD_SECONDS)]))).not.toBeNull()
    expect(taken(read(5_000, [{ ...setup(86_400), comment: 'H#wrns80gb' }]))).toBeNull()
  })

  it('a read that shows this request’s mark on any order says so, whatever its magic or state — of its own login’s read', () => {
    const shown = order({ magic: 777, state: 'CANCELED', done_unix: brokerUnix('2026-11-24T13:30:00') })
    expect(markSeen(ROW, orders([handOrder, shown]))).toBe(true)
    expect(markSeen(ROW, orders([handOrder, shown], { connected: false, refused: 3 }))).toBe(true)
    expect(markSeen(ROW, orders([handOrder]))).toBe(false)
    expect(markSeen(ROW, orders([shown], { login: LOGIN + 1 }))).toBe(false)
    expect(markSeen(ROW, null)).toBe(false)
  })
})
