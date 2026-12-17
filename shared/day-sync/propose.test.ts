import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { DEALS, DEALS_CLOCK_STUCK, POSITION_385781746 } from '../../server/test-support/deals-snapshot.ts'
import { makeCardOfKind, makeTradeCard } from '../../server/test-support/fixtures.ts'
import { CARD_KINDS } from '../card-kinds/index.ts'
import { cardsOfKind } from '../card-kinds/link.ts'
import type { Card } from '../schemas/card.ts'
import type { DayOrder } from '../schemas/day-order.ts'
import type { Deal, DealsSnapshot } from '../schemas/deal.ts'
import type { Instrument } from '../schemas/instrument.ts'
import type { SyncRow } from './proposal.ts'
import { proposeDaySync, type DaySyncInput } from './propose.ts'
import { withoutRefusedPositions } from '../refused-deals.ts'
import { NO_FRAME, NO_READING } from '../../server/test-support/instrument-row.ts'

/**
 * **The day sync's engine against his own 2026-10-06** (day 23A-2) — `DEALS` is that day as the connector
 * answered it: three openings (gold 0.01, US30 0.01, gold 0.15), two closes, three cancelled pending orders,
 * a clock measured at +03:00. His machine is in Tehran, and which local day a deal falls on depends on that,
 * so every case runs there.
 */

const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})

const instrument = (symbol: string, price_scale: number, value_per_unit_minor: number): Instrument => ({
  account_id: 'acct-his', ...NO_READING, ...NO_FRAME,
  symbol, price_scale, value_per_unit_minor, lot_step: 1, min_lot: 1, value_source: 'SEEDED',
  created_at: '2026-09-12T00:00:00+03:30', updated_at: '2026-09-12T00:00:00+03:30',
  confirmed_login: null, fill_login: null, fill_ticket: null, fill_open_price_scaled: null,
  fill_close_price_scaled: null, fill_volume_lots_hundredths: null, fill_profit_minor: null,
})
const JOURNAL = [instrument('XAUUSD', 100, 10_000), instrument('US30', 10, 100)]

const ACCOUNT = 'acct-his'
const DAY = '2026-10-06'

function input(overrides: Partial<DaySyncInput> = {}): DaySyncInput {
  return { day: DAY, snapshot: DEALS, instruments: JOURNAL, binding: 'matching', ticketed: [], dayCards: [], deletedTicketed: [], openPlans: [], closedPlanIds: [], executorTickets: [], clockHistory: [], stopReads: null, balanceFacts: null, ...overrides }
}

/** The rows a deal became — his three cancelled orders are `#plan` rows of their own since 23B-5 (D-359). */
const dealRows = (rows: readonly SyncRow[]) => rows.filter((row) => row.ticket.startsWith('DEAL:'))

const ok = (proposal: ReturnType<typeof proposeDaySync>) => {
  if (!proposal.ok) throw new Error(`refused: ${JSON.stringify(proposal.refusal)}`)
  return proposal
}

/** The broker's 10-06 midnight, on its own clock encoded as UTC (as `deal-windows.ts` builds it). */
const BROKER_MIDNIGHT = 1_791_244_800

const opening = (overrides: Partial<Deal>): Deal => ({
  ticket: 'DEAL:900000001', order: 900_000_001, position_id: 900_000_001, symbol: 'XAUUSD', deal_type: 'BUY',
  entry: 'IN', price_scale: 100, price_scaled: 414_000, volume_lots_hundredths: 1, commission_minor: -7,
  swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: BROKER_MIDNIGHT + 43_200, ...overrides,
})

/** D-518: a deal the connector refused, as the reading reaches the engine — its position already held back. */
describe('a deal the connector refused', () => {
  const REFUSAL = { ticket: 'DEAL:342001982', symbol: 'XAUUSD', position_id: 385_735_537, broker_time_unix: 1_791_286_945, detail: 'volume 0.015 lots is not a whole hundredth of a lot' }
  const snapshot = withoutRefusedPositions({ ...DEALS, deals_refused: [REFUSAL] })

  it('is named by its ticket with the connector’s own sentence, and nothing of its position is a row', () => {
    const proposal = ok(proposeDaySync(input({ snapshot })))
    expect(proposal.refused).toContainEqual({ ticket: 'DEAL:342001982', symbol: 'XAUUSD', refusal: { reason: 'deal-unconvertible', detail: REFUSAL.detail } })
    // His other two positions of the day are offered whole: US30's opening, and gold 0.15 in and out.
    expect(dealRows(proposal.rows).map((row) => [row.ticket, row.choice])).toEqual([
      ['DEAL:342046468', 'write'], ['DEAL:342074340', 'write'], ['DEAL:342133428', 'write'],
    ])
  })

  it('leaves the pyramid of every trade on its symbol unknown, and another symbol’s as it was', () => {
    const add = opening({ ticket: 'DEAL:900000009', order: 900_000_009, position_id: 900_000_009, broker_time_unix: 1_791_297_973 + 60 })
    const index = opening({ ticket: 'DEAL:900000010', order: 900_000_010, position_id: 900_000_010, symbol: 'US30', price_scale: 10, broker_time_unix: 1_791_294_662 + 60 })
    const withAdds = { ...snapshot, deals: [...snapshot.deals, add, index] }
    const legOf = (from: DealsSnapshot, ticket: string) => ok(proposeDaySync(input({ snapshot: from }))).rows.find((row) => row.ticket === ticket)?.columns.leg_index
    expect([legOf(withAdds, 'DEAL:900000009'), legOf(withAdds, 'DEAL:900000010')]).toEqual([undefined, 2])
    expect(legOf({ ...withAdds, deals_refused: [] }, 'DEAL:900000009')).toBe(2)
  })
})

describe('his 2026-10-06', () => {
  it('proposes an unticked #plan for each of his three cancelled orders, a ticked #trade for each opening, then a #result for each close', () => {
    const { rows } = ok(proposeDaySync(input()))
    expect(rows.map((row) => [row.ticket, row.kind, row.choice])).toEqual([
      // A plan for an order already ended is opt-in (spec §3's last row, D-313): it would be written dead, with its closure.
      ['ORDER:385835207', 'PLAN', 'skip'],
      ['ORDER:385835371', 'PLAN', 'skip'],
      ['ORDER:385836186', 'PLAN', 'skip'],
      ['DEAL:341997839', 'TRADE', 'write'],
      ['DEAL:342046468', 'TRADE', 'write'],
      ['DEAL:342074340', 'TRADE', 'write'],
      ['DEAL:342001982', 'RESULT', 'write'],
      ['DEAL:342133428', 'RESULT', 'write'],
    ])
  })

  it('writes the deal’s own figures: the four facts, the costs, the broker’s stamp and his instant', () => {
    const [gold] = dealRows(ok(proposeDaySync(input())).rows)
    expect(gold?.columns).toEqual({
      symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 414_674, volume_lots_hundredths: 1,
      // His opening order carried no stop (D-319): none is invented.
      stop_price_scaled: null, target_price_scaled: null,
      mt5_ticket: 'DEAL:341997839', commission_minor: -7, swap_minor: 0, mt5_broker_time: '2026-10-06T11:35:33',
      // The position the deal opened (0023): what a guard alert names, so the card can be found for it.
      mt5_position_ticket: 'POSITION:385735537',
      occurred_at: '2026-10-06T12:05:33+03:30',
      // No other gold long was open when it opened: the first leg of a pyramid named after its own deal (5L-B2).
      pyramid_id: 'DEAL:341997839', leg_index: 1,
    })
    expect(gold?.plan).toBeNull()
  })

  /**
   * **His Buy Stop 0.20 @ 4195.97, placed 15:17:53 and cancelled 16:33:56** (spec §6's own example; 23B-5, D-359). No
   * plan holds its ticket — the one he typed at 15:48 has none — so it is offered as a plan he may write, already closed
   * by the broker's own state, and never ticked by default. No closure row: there is no plan in the journal to close.
   */
  it('offers his cancelled Buy Stop as an unticked #plan carrying the broker’s closure — and no closure row', () => {
    const proposal = ok(proposeDaySync(input()))
    const buyStop = proposal.rows.find((row) => row.ticket === 'ORDER:385836186')
    expect(buyStop).toMatchObject({
      kind: 'PLAN', choice: 'skip', broker_time: '2026-10-06T15:17:53',
      columns: { entry_price_scaled: 419_597, volume_lots_hundredths: 20, occurred_at: '2026-10-06T15:47:53+03:30' },
      closure: { state: 'CANCELED', broker_time: '2026-10-06T16:33:56', closed_at: '2026-10-06T17:03:56+03:30' },
    })
    expect(proposal.closures).toEqual([])
  })

  it('proposes nothing it already holds, the second time — every opening is "already synced"', () => {
    const ticketed = ['DEAL:341997839', 'DEAL:342046468', 'DEAL:342074340'].map((ticket) =>
      makeTradeCard(ACCOUNT, { id: ticket, mt5_ticket: ticket }),
    )
    const proposal = ok(proposeDaySync(input({ ticketed })))
    expect(cardsOfKind(proposal.rows, 'TRADE')).toEqual([])
    expect(proposal.synced.map((row) => row.ticket)).toEqual(['DEAL:341997839', 'DEAL:342046468', 'DEAL:342074340'])
  })

  it('refuses a symbol the journal has no row for by name, and still proposes the rest', () => {
    const proposal = ok(proposeDaySync(input({ instruments: [JOURNAL[0] as Instrument] })))
    expect(cardsOfKind(proposal.rows, 'TRADE').map((row) => row.ticket)).toEqual(['DEAL:341997839', 'DEAL:342074340'])
    expect(proposal.refused).toEqual([
      { ticket: 'DEAL:342046468', symbol: 'US30', refusal: { reason: 'unknown-symbol', symbol: 'US30' } },
    ])
  })
})

/**
 * **The pyramid a `#trade` is a leg of** (5L-B2, Addendum B §7) — proposed from the deals of the read, by
 * `shared/pyramids.ts`, the same function the live guard counts adds with.
 *
 * Red-proofs, each run against this file alone (four): the pyramid left off the row's columns; an add not named for
 * the preview; a first leg named as an add; the pyramids made out from the day's deals only, so a leg of yesterday's
 * pyramid is numbered 1 — each turned a case below red.
 */
describe('the pyramid a #trade is a leg of (5L-B2)', () => {
  const second = (overrides: Partial<Deal> = {}): Deal =>
    opening({ ticket: 'DEAL:900000002', order: 900_000_002, position_id: 900_000_002, broker_time_unix: BROKER_MIDNIGHT + 43_800, ...overrides })
  const proposed = (deals: Deal[]) => dealRows(ok(proposeDaySync(input({ snapshot: { ...DEALS, deals, opening_orders: [], orders: [] } }))).rows)

  /** His own day: gold closed before the next gold opened, and US30 is another symbol — three pyramids of one leg. */
  it('names each of his three trades the first leg of a pyramid of its own, with nothing to refuse', () => {
    const trades = cardsOfKind(ok(proposeDaySync(input())).rows, 'TRADE')
    expect(trades.map((row) => [row.columns.pyramid_id, row.columns.leg_index, row.add])).toEqual([
      ['DEAL:341997839', 1, null], ['DEAL:342046468', 1, null], ['DEAL:342074340', 1, null],
    ])
  })

  it('proposes a deal opened while an earlier leg was open as that pyramid’s next leg, and says when it began', () => {
    const [first, add] = proposed([opening({}), second()])
    expect([first?.columns.pyramid_id, first?.columns.leg_index, first?.add]).toEqual(['DEAL:900000001', 1, null])
    expect(add?.columns).toMatchObject({ mt5_ticket: 'DEAL:900000002', pyramid_id: 'DEAL:900000001', leg_index: 2 })
    expect(add?.add).toEqual({ leg_index: 2, began_broker_time: '2026-10-06T12:00:00' })
    expect(add?.choice).toBe('write')
  })

  it('begins a new pyramid when the earlier leg had closed, and keeps the other direction apart', () => {
    const closed = opening({ ticket: 'DEAL:900000009', order: 900_000_009, deal_type: 'SELL', entry: 'OUT', broker_time_unix: BROKER_MIDNIGHT + 43_500 })
    expect(cardsOfKind(proposed([opening({}), closed, second()]), 'TRADE').map((row) => [row.columns.leg_index, row.add])).toEqual([[1, null], [1, null]])
    expect(proposed([opening({}), second({ deal_type: 'SELL' })]).map((row) => [row.columns.pyramid_id, row.add])).toEqual([['DEAL:900000001', null], ['DEAL:900000002', null]])
  })

  /** The first leg opened at the broker's 23:00 yesterday and is still open: it is no row of today's, and today's deal is its add. */
  it('numbers a leg by its whole pyramid, also when the first leg opened on another day', () => {
    const yesterday = opening({ broker_time_unix: BROKER_MIDNIGHT - 3_600 })
    const rows = proposed([yesterday, second()])
    expect(rows.map((row) => row.ticket)).toEqual(['DEAL:900000002'])
    expect(rows[0]?.columns).toMatchObject({ pyramid_id: 'DEAL:900000001', leg_index: 2 })
    expect(rows[0]?.add).toEqual({ leg_index: 2, began_broker_time: '2026-10-05T23:00:00' })
  })

  /** Position 777 closes at 12:20 and its opening is older than the read: it was open at 12:10, so the deal then may be its add. */
  it('proposes no pyramid at all when the read does not hold the pyramid’s first leg — nothing is guessed', () => {
    const orphan = opening({ ticket: 'DEAL:900000009', order: 900_000_009, position_id: 777, deal_type: 'SELL', entry: 'OUT', profit_minor: 50, broker_time_unix: BROKER_MIDNIGHT + 44_400 })
    const [trade] = cardsOfKind(proposed([second(), orphan]), 'TRADE')
    expect(trade?.columns).not.toHaveProperty('pyramid_id')
    expect(trade?.columns).not.toHaveProperty('leg_index')
    expect(trade?.add).toBeNull()
  })
})

describe('which side of a position a deal is (sideOfDeal, 23B-1c)', () => {
  /**
   * **His 342040905 is a close, and the engine counts it as one** — never refused as "not a closing deal",
   * the mistake `FARSI_COPY_REVIEW.md` §31's example made. The deal it closed, 342040841, is a `#trade` row.
   */
  it('proposes his 342040841 as a #trade and his 342040905 as the #result that settles it', () => {
    const snapshot: DealsSnapshot = { ...DEALS, deals: [...POSITION_385781746], orders: [] }
    const proposal = ok(proposeDaySync(input({ snapshot })))
    expect(proposal.rows.map((row) => [row.ticket, row.kind, row.settles])).toEqual([
      ['DEAL:342040841', 'TRADE', null],
      ['DEAL:342040905', 'RESULT', { row_ticket: 'DEAL:342040841' }],
    ])
    expect(proposal.refused).toEqual([])
  })

  /** A reversal is neither side: refused by name, with the fill's sentence — not counted as a close. */
  it('refuses an INOUT deal by its entry, and counts it as nothing else', () => {
    const reversal = opening({ entry: 'INOUT' })
    const snapshot: DealsSnapshot = { ...DEALS, deals: [reversal], orders: [] }
    const proposal = ok(proposeDaySync(input({ snapshot })))
    expect(proposal.rows).toEqual([])
    expect(proposal.refused).toEqual([
      { ticket: reversal.ticket, symbol: 'XAUUSD', refusal: { reason: 'not-an-opening-deal', entry: 'INOUT' } },
    ])
  })
})

describe('which day a fact belongs to', () => {
  it('is his local day: 23:59:59 is the tab’s, 00:00:00 is the next', () => {
    // Broker 23:29:59 is UTC 20:29:59 at +03:00, which is 23:59:59 in Tehran.
    const lastSecond = opening({ ticket: 'DEAL:900000001', broker_time_unix: BROKER_MIDNIGHT + 84_599 })
    const nextDay = opening({ ticket: 'DEAL:900000002', order: 900_000_002, position_id: 900_000_002, broker_time_unix: BROKER_MIDNIGHT + 84_600 })
    const snapshot: DealsSnapshot = { ...DEALS, deals: [lastSecond, nextDay], orders: [] }
    expect(ok(proposeDaySync(input({ snapshot }))).rows.map((row) => row.ticket)).toEqual(['DEAL:900000001'])
    expect(ok(proposeDaySync(input({ snapshot, day: '2026-10-07' }))).rows.map((row) => row.ticket)).toEqual(['DEAL:900000002'])
  })
})

describe('the sync is refused as a whole', () => {
  it('when the clock cannot be measured and none was ever stored for this login — the day of a deal is then unknown (D-321, D-380)', () => {
    expect(proposeDaySync(input({ snapshot: DEALS_CLOCK_STUCK }))).toEqual({
      ok: false,
      refusal: { reason: 'clock', clock: 'quote-not-advancing', detail: expect.any(String) as string },
    })
  })

  it.each(['mismatched', 'unbound'] as const)('when the terminal is %s (D-244)', (binding) => {
    expect(proposeDaySync(input({ binding }))).toEqual({ ok: false, refusal: { reason: 'binding', binding } })
  })
})

/**
 * **A weekend** (owner's ruling 2026-10-10, D-380): no quote moves, so this read cannot measure the clock. A measurement
 * stored for this login — his Friday's — places every row, and every row says the clock was assumed.
 */
describe('a read that cannot measure the clock, with a measurement stored', () => {
  /** Stored on the broker's Friday 2026-10-09: +03:00, the offset his 10-06 was in. */
  const FRIDAY = { broker_day: '2026-10-09', offset_minutes: 180 }

  it('syncs: every row marked "clock assumed", and the proposal names the measurement it used', () => {
    // 10-06 has a measurement of its own, so D-348 alone would vouch for its rows; on a weekend read they are still
    // assumed — the owner's "every row" — and the latest stored, Friday's, is the one named.
    const TUESDAY = { broker_day: '2026-10-06', offset_minutes: 180 }
    const weekend = ok(proposeDaySync(input({ snapshot: DEALS_CLOCK_STUCK, clockHistory: [TUESDAY, FRIDAY] })))
    expect(weekend.clock_from).toEqual(FRIDAY)
    expect(weekend.rows.length).toBeGreaterThan(0)
    expect(weekend.rows.filter((row) => !row.clock_assumed).map((row) => row.ticket)).toEqual([])
  })

  it('places each row on the day and at the instant a measured read does — only the label differs', () => {
    const placedOf = (proposal: ReturnType<typeof ok>) => proposal.rows.map((row) => [row.ticket, row.day, row.columns.occurred_at])
    const weekend = ok(proposeDaySync(input({ snapshot: DEALS_CLOCK_STUCK, clockHistory: [FRIDAY] })))
    expect(placedOf(weekend)).toEqual(placedOf(ok(proposeDaySync(input()))))
  })

  it('names no stored measurement when this read measured the clock itself', () => {
    expect(ok(proposeDaySync(input({ clockHistory: [FRIDAY] }))).clock_from).toBeNull()
  })
})

describe('a pending order', () => {
  /** A Buy Limit set up at broker 12:00 (his 12:30) and filled: his decision, made in MetaTrader (R-c). */
  const limit: DayOrder = {
    ticket: 'ORDER:900000010', symbol: 'XAUUSD', placed_type: 'BUY_LIMIT', direction: 'LONG', state: 'FILLED',
    setup_unix: BROKER_MIDNIGHT + 43_200, done_unix: BROKER_MIDNIGHT + 43_800, position_id: 900_000_010,
    volume_lots_hundredths: 10, price_scale: 100, entry_scaled: 414_000, stop_scaled: 413_500, target_scaled: 415_000,
  }
  const filled = opening({ ticket: 'DEAL:900000011', order: 900_000_010, position_id: 900_000_010, broker_time_unix: BROKER_MIDNIGHT + 43_800, volume_lots_hundredths: 10 })
  const snapshot: DealsSnapshot = { ...DEALS, deals: [filled], orders: [limit] }

  it('becomes a ticked #plan at its setup time, and its deal a #trade recorded from that plan', () => {
    const { rows } = ok(proposeDaySync(input({ snapshot })))
    expect(rows.map((row) => [row.ticket, row.kind, row.choice, row.plan])).toEqual([
      ['ORDER:900000010', 'PLAN', 'write', null],
      ['DEAL:900000011', 'TRADE', 'write', { row_ticket: 'ORDER:900000010' }],
    ])
    expect(rows[0]?.columns).toMatchObject({
      plan_source: 'PENDING_ORDER', mt5_ticket: 'ORDER:900000010', entry_price_scaled: 414_000,
      stop_price_scaled: 413_500, occurred_at: '2026-10-06T12:30:00+03:30',
    })
  })

  it('already in the journal is "already synced", and its deal links to that card', () => {
    const plan: Card = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { id: 'plan-1', mt5_ticket: 'ORDER:900000010', plan_source: 'PENDING_ORDER' })
    const proposal = ok(proposeDaySync(input({ snapshot, ticketed: [plan] })))
    expect(proposal.synced).toEqual([{ ticket: 'ORDER:900000010', kind: 'PLAN' }])
    expect(proposal.rows.map((row) => [row.ticket, row.plan])).toEqual([['DEAL:900000011', { card_id: 'plan-1' }]])
  })

  it('placed as a market order is never a plan (R-c)', () => {
    const market: DayOrder = { ...limit, placed_type: 'BUY', entry_scaled: null }
    const proposal = ok(proposeDaySync(input({ snapshot: { ...snapshot, orders: [market] } })))
    expect(proposal.rows.map((row) => row.kind)).toEqual(['TRADE'])
  })
})

/**
 * **A pending order that is exactly a `#plan` he already wrote** (PLAN-1, owner's instruction 2026-10-13: "link it
 * instead of creating a duplicate"). The plan here is written the evening BEFORE, on another tab — a look-alike
 * (`twinOf`) is a card of the row's own day within fifteen minutes, so it would never have found it.
 *
 * Red-proofs, each a mutation of `propose.ts` or `row-choice.ts` run against this file alone, each red: the match not
 * asked for (the row was a second plan, ticked); the default left on `skip`; the order's own plan offered to a second
 * identical order (two rows linking one card, which the apply refuses); a matched order that had already ended
 * linked by default.
 */
describe('a pending order that is a plan he already wrote (PLAN-1)', () => {
  const limit: DayOrder = {
    ticket: 'ORDER:900000030', symbol: 'XAUUSD', placed_type: 'SELL_LIMIT', direction: 'SHORT', state: 'PLACED',
    setup_unix: BROKER_MIDNIGHT + 43_200, done_unix: null, position_id: null,
    volume_lots_hundredths: 184, price_scale: 100, entry_scaled: 415_000, stop_scaled: 415_600, target_scaled: 413_800,
  }
  const his = (more: Partial<Card> = {}): Card => makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, {
    id: 'from-the-calculator', day: '2026-10-05', occurred_at: '2026-10-05T22:10:00+03:30', symbol: 'XAUUSD', direction: 'SHORT',
    entry_price_scaled: 415_000, stop_price_scaled: 415_600, target_price_scaled: 413_800, volume_lots_hundredths: 184, ...more,
  })
  const rowsWith = (openPlans: Card[], orders: DayOrder[] = [limit]) => ok(proposeDaySync(input({ snapshot: { ...DEALS, deals: [], orders }, openPlans }))).rows

  it('is offered LINKED to that plan by default, filling its ticket and nothing he typed', () => {
    const [row] = rowsWith([his()])
    expect(row).toMatchObject({ ticket: 'ORDER:900000030', kind: 'PLAN', choice: 'link', twin: { card_id: 'from-the-calculator' }, link: { fills: ['mt5_ticket'], keeps: [] } })
  })

  it('is still that plan one unit of the last decimal away, and a new plan two units away', () => {
    expect(rowsWith([his({ entry_price_scaled: 415_001, stop_price_scaled: 415_599 })])[0]).toMatchObject({ choice: 'link', twin: { card_id: 'from-the-calculator' } })
    expect(rowsWith([his({ entry_price_scaled: 415_002 })])[0]).toMatchObject({ choice: 'write', twin: null, link: null })
  })

  it('is a new plan, ticked, when two of his plans both fit — and beside a plan of another size', () => {
    expect(rowsWith([his(), his({ id: 'another' })])[0]).toMatchObject({ choice: 'write', twin: null })
    expect(rowsWith([his({ volume_lots_hundredths: 100 })])[0]).toMatchObject({ choice: 'write', twin: null })
  })

  it('gives one plan to one order: a second identical order is a plan of its own', () => {
    const second: DayOrder = { ...limit, ticket: 'ORDER:900000031', setup_unix: BROKER_MIDNIGHT + 43_260 }
    expect(rowsWith([his()], [limit, second]).map((row) => [row.ticket, row.choice, row.twin?.card_id ?? null])).toEqual([
      ['ORDER:900000030', 'link', 'from-the-calculator'],
      ['ORDER:900000031', 'write', null],
    ])
  })

  it('stays unticked when the order already ended: a dead plan is his to record, linked or not', () => {
    const cancelled: DayOrder = { ...limit, state: 'CANCELED', done_unix: BROKER_MIDNIGHT + 44_000 }
    expect(rowsWith([his()], [cancelled])[0]).toMatchObject({ choice: 'skip', twin: { card_id: 'from-the-calculator' }, closure: { state: 'CANCELED' } })
  })

  it('leaves a look-alike of the row’s own day exactly as it was: named, unticked, never linked by itself', () => {
    const lookAlike = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, {
      id: 'typed-plan', day: DAY, occurred_at: '2026-10-06T12:35:00+03:30', symbol: 'XAUUSD', direction: 'SHORT', volume_lots_hundredths: 184,
      entry_price_scaled: 415_050, stop_price_scaled: 415_600,
    })
    const [row] = ok(proposeDaySync(input({ snapshot: { ...DEALS, deals: [], orders: [limit] }, dayCards: [lookAlike], openPlans: [lookAlike] }))).rows
    expect(row).toMatchObject({ choice: 'skip', twin: { card_id: 'typed-plan' } })
  })

  it('carries its fill with it: the deal’s #trade row is recorded from the plan row, linked or written', () => {
    const filledOrder: DayOrder = { ...limit, state: 'FILLED', done_unix: BROKER_MIDNIGHT + 43_800, position_id: 900_000_030 }
    const deal = opening({ ticket: 'DEAL:900000032', order: 900_000_030, position_id: 900_000_030, deal_type: 'SELL', price_scaled: 415_000, broker_time_unix: BROKER_MIDNIGHT + 43_800, volume_lots_hundredths: 184 })
    const rows = ok(proposeDaySync(input({ snapshot: { ...DEALS, deals: [deal], orders: [filledOrder] }, openPlans: [his()] }))).rows
    expect(rows.map((row) => [row.ticket, row.choice, row.plan])).toEqual([
      ['ORDER:900000030', 'link', null],
      ['DEAL:900000032', 'write', { row_ticket: 'ORDER:900000030' }],
    ])
  })
})

describe('a #trade he wrote by hand (§4, D-311)', () => {
  /**
   * **His own pair**: the 0.15-lot deal is 15:16:13 on his clock, and he typed a `#trade` at 15:22 with no
   * ticket — 5 min 47 s apart. The row is NAMED beside it and left unticked; nothing links them here.
   */
  it('leaves the deal’s row unticked and names the card that may already be it', () => {
    const typed = makeTradeCard(ACCOUNT, {
      id: 'typed', day: DAY, occurred_at: '2026-10-06T15:22:00+03:30', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 15,
    })
    const big = ok(proposeDaySync(input({ dayCards: [typed] }))).rows.find((row) => row.ticket === 'DEAL:342074340')
    expect(big?.choice).toBe('skip')
    expect(big?.twin).toEqual({ card_id: 'typed', occurred_at: typed.occurred_at, updated_at: typed.updated_at })
  })

  /** **His other half of the pair**: a `#plan` he typed beside a pending order the sync would write (S1, 23A-2). */
  it('leaves a pending order’s plan row unticked beside a #plan he wrote by hand', () => {
    const order: DayOrder = {
      ticket: 'ORDER:900000020', symbol: 'XAUUSD', placed_type: 'BUY_STOP', direction: 'LONG', state: 'PLACED',
      setup_unix: BROKER_MIDNIGHT + 43_200, done_unix: null, position_id: null, volume_lots_hundredths: 15,
      price_scale: 100, entry_scaled: 419_597, stop_scaled: null, target_scaled: null,
    }
    const typed = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, {
      id: 'typed-plan', day: DAY, occurred_at: '2026-10-06T12:35:00+03:30', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 15,
    })
    const [row] = ok(proposeDaySync(input({ snapshot: { ...DEALS, deals: [], orders: [order] }, dayCards: [typed] }))).rows
    expect(row?.choice).toBe('skip')
    expect(row?.twin?.card_id).toBe('typed-plan')
  })

  it('is no twin on another volume, and none once it holds a ticket', () => {
    const otherVolume = makeTradeCard(ACCOUNT, { id: 'a', day: DAY, occurred_at: '2026-10-06T15:22:00+03:30', volume_lots_hundredths: 20 })
    const ticketed = makeTradeCard(ACCOUNT, { id: 'b', day: DAY, occurred_at: '2026-10-06T15:22:00+03:30', volume_lots_hundredths: 15, mt5_ticket: 'DEAL:1' })
    const rows = dealRows(ok(proposeDaySync(input({ dayCards: [otherVolume, ticketed] }))).rows)
    expect(rows.every((row) => row.choice === 'write' && row.twin === null)).toBe(true)
  })
})

describe('a ticket whose card he deleted (D-324)', () => {
  /**
   * The owner's ruling, 2026-10-08: a deal whose `#trade` he deleted is offered again — its ticket is free (D-229)
   * — but **unticked**, with the card it was on named. Never silently ticked again.
   */
  it('is proposed on skip, naming the deleted card, and is never ticked again by default', () => {
    const deleted = makeTradeCard(ACCOUNT, { id: 'gone', mt5_ticket: 'DEAL:341997839', deleted_at: '2026-10-07T09:00:00+03:30' })
    const [gold, ...rest] = dealRows(ok(proposeDaySync(input({ deletedTicketed: [deleted] }))).rows)
    expect(gold).toMatchObject({ ticket: 'DEAL:341997839', choice: 'skip', deleted: { card_id: 'gone', deleted_at: deleted.deleted_at } })
    // The two other openings stay ticked; the close of the deleted trade's position travels with its row, on skip.
    expect(rest.map((row) => [row.ticket, row.choice, row.deleted])).toEqual([
      ['DEAL:342046468', 'write', null],
      ['DEAL:342074340', 'write', null],
      ['DEAL:342001982', 'skip', null],
      ['DEAL:342133428', 'write', null],
    ])
  })

  it('names a deleted #plan by its order or by its position', () => {
    const order: DayOrder = {
      ticket: 'ORDER:900000030', symbol: 'XAUUSD', placed_type: 'BUY_LIMIT', direction: 'LONG', state: 'FILLED',
      setup_unix: BROKER_MIDNIGHT + 43_200, done_unix: BROKER_MIDNIGHT + 43_800, position_id: 900_000_031,
      volume_lots_hundredths: 10, price_scale: 100, entry_scaled: 414_000, stop_scaled: null, target_scaled: null,
    }
    const snapshot: DealsSnapshot = { ...DEALS, deals: [], orders: [order] }
    for (const ticket of ['ORDER:900000030', 'POSITION:900000031']) {
      const deleted = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { id: ticket, mt5_ticket: ticket, deleted_at: '2026-10-07T09:00:00+03:30' })
      const [row] = ok(proposeDaySync(input({ snapshot, deletedTicketed: [deleted] }))).rows
      expect([row?.choice, row?.deleted?.card_id]).toEqual(['skip', ticket])
    }
  })

  it('a deleted card of ANOTHER kind holding the ticket does not count', () => {
    const plan = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { id: 'p', mt5_ticket: 'POSITION:385735537', deleted_at: '2026-10-07T09:00:00+03:30' })
    const rows = dealRows(ok(proposeDaySync(input({ deletedTicketed: [plan] }))).rows)
    expect(rows.every((row) => row.deleted === null && row.choice === 'write')).toBe(true)
  })
})

describe('linking a row to the card he typed (R-a, D-311, D-323)', () => {
  const typedTrade = (overrides: Partial<Card> = {}) => makeTradeCard(ACCOUNT, {
    id: 'typed', day: DAY, occurred_at: '2026-10-06T15:22:00+03:30', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 15,
    ...overrides,
  })
  const big = (dayCards: Card[], extra: Partial<DaySyncInput> = {}) =>
    ok(proposeDaySync(input({ dayCards, ...extra }))).rows.find((row) => row.ticket === 'DEAL:342074340')

  it('would fill his card’s blank ticket, costs and broker stamp — never a price or a time', () => {
    expect(big([typedTrade()])?.link).toEqual({
      fills: ['mt5_ticket', 'commission_minor', 'swap_minor', 'mt5_broker_time', 'mt5_position_ticket'],
      keeps: [],
    })
  })

  it('keeps a value he typed and names it, rather than filling over it', () => {
    expect(big([typedTrade({ commission_minor: -100 })])?.link).toEqual({
      fills: ['mt5_ticket', 'swap_minor', 'mt5_broker_time', 'mt5_position_ticket'],
      keeps: [{ column: 'commission_minor', typed: -100 }],
    })
  })

  it('says nothing of a value he typed that already agrees', () => {
    expect(big([typedTrade({ swap_minor: 0 })])?.link?.fills).not.toContain('swap_minor')
    expect(big([typedTrade({ swap_minor: 0 })])?.link?.keeps).toEqual([])
  })

  it('fills the plan link when the deal’s plan is a card he holds, and keeps a different one he chose', () => {
    const plan = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { id: 'plan-big', mt5_ticket: 'POSITION:385816903', plan_source: 'OPEN_POSITION' })
    expect(big([typedTrade()], { ticketed: [plan] })?.link?.fills).toContain('from_plan_card_id')
    const other = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { id: 'other' })
    expect(big([typedTrade({ from_plan_card_id: other.id })], { ticketed: [plan] })?.link?.keeps)
      .toEqual([{ column: 'from_plan_card_id', typed: 'other' }])
  })

  it('a #plan row offers his typed plan only the ticket — `plan_source` stays his', () => {
    const order: DayOrder = {
      ticket: 'ORDER:900000020', symbol: 'XAUUSD', placed_type: 'BUY_STOP', direction: 'LONG', state: 'PLACED',
      setup_unix: BROKER_MIDNIGHT + 43_200, done_unix: null, position_id: null, volume_lots_hundredths: 15,
      price_scale: 100, entry_scaled: 419_597, stop_scaled: null, target_scaled: null,
    }
    const typed = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, {
      id: 'typed-plan', day: DAY, occurred_at: '2026-10-06T12:35:00+03:30', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 15,
    })
    const [row] = ok(proposeDaySync(input({ snapshot: { ...DEALS, deals: [], orders: [order] }, dayCards: [typed] }))).rows
    expect(row?.link).toEqual({ fills: ['mt5_ticket'], keeps: [] })
  })

  it('has no link on a row with no twin', () => {
    expect(ok(proposeDaySync(input())).rows.every((row) => row.link === null)).toBe(true)
  })
})

describe('a #plan he typed that a deal was taken from (D-326)', () => {
  /** His other half of the pair: the `#plan` he typed at 15:21 for the 0.15-lot market deal of 15:16:13. */
  const typedPlan = (overrides: Partial<Card> = {}) => makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, {
    id: 'typed-plan', day: DAY, occurred_at: '2026-10-06T15:21:00+03:30', symbol: 'XAUUSD', direction: 'LONG',
    volume_lots_hundredths: 15, ...overrides,
  })
  const big = (extra: Partial<DaySyncInput>) => ok(proposeDaySync(input(extra))).rows.find((row) => row.ticket === 'DEAL:342074340')

  it('is offered on the deal’s row, from the open plans, and the row stays on write — the plan is opt-in', () => {
    const plan = typedPlan()
    expect(big({ openPlans: [plan] })).toMatchObject({
      choice: 'write', plan: null,
      plan_twin: { card_id: 'typed-plan', occurred_at: plan.occurred_at, updated_at: plan.updated_at },
    })
  })

  it('is not offered when a ticket already names the deal’s plan', () => {
    const ticketed = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { id: 'by-ticket', mt5_ticket: 'POSITION:385816903', plan_source: 'OPEN_POSITION' })
    expect(big({ openPlans: [typedPlan()], ticketed: [ticketed] })?.plan_twin).toBeNull()
  })

  it('is not offered beside a typed #trade that already names its plan (data-integrity-reviewer, 23B-1)', () => {
    const typed = makeTradeCard(ACCOUNT, {
      id: 'typed', day: DAY, occurred_at: '2026-10-06T15:22:00+03:30', symbol: 'XAUUSD', direction: 'LONG',
      volume_lots_hundredths: 15, from_plan_card_id: 'another',
    })
    expect(big({ openPlans: [typedPlan()], dayCards: [typed] })?.plan_twin).toBeNull()
  })

  it('is not a plan that holds a ticket, or one of another volume', () => {
    expect(big({ openPlans: [typedPlan({ mt5_ticket: 'ORDER:1', plan_source: 'PENDING_ORDER' })] })?.plan_twin).toBeNull()
    expect(big({ openPlans: [typedPlan({ volume_lots_hundredths: 20 })] })?.plan_twin).toBeNull()
  })
})

describe('a #result from each closing deal (23B-1d)', () => {
  const resultsOf = (proposal: ReturnType<typeof ok>) => cardsOfKind(proposal.rows, 'RESULT')

  /** His two closes: 5.26 − 0.07 and −188.25 − 1.12, each the deal's own net, each settling its own position's trade row. */
  it('nets each of his closes and settles the #trade row of its own position', () => {
    const [win, loss] = resultsOf(ok(proposeDaySync(input())))
    expect(win).toMatchObject({
      ticket: 'DEAL:342001982', symbol: 'XAUUSD', settles: { row_ticket: 'DEAL:341997839' }, link: null, plan: null,
      columns: {
        profit_minor: 519, loss_minor: 0, mt5_ticket: 'DEAL:342001982', commission_minor: -7, swap_minor: 0,
        mt5_broker_time: '2026-10-06T11:42:25', occurred_at: '2026-10-06T12:12:25+03:30',
      },
    })
    expect(loss).toMatchObject({ settles: { row_ticket: 'DEAL:342074340' }, columns: { profit_minor: 0, loss_minor: 18_937 } })
  })

  /**
   * **A partial close is two results settling one trade** (MT5 §7.3) — and with the trade's own entry commission (R-b)
   * the three cards move the balance by exactly the broker's three deals, entry and both exits (`balance.test.ts`).
   */
  it('writes a partial close as one row per closing deal, both settling the one trade', () => {
    const entry = opening({ volume_lots_hundredths: 10, commission_minor: -70 })
    const first = opening({ ticket: 'DEAL:900000002', order: 900_000_002, deal_type: 'SELL', entry: 'OUT', volume_lots_hundredths: 4, commission_minor: -28, profit_minor: 1_200, broker_time_unix: entry.broker_time_unix + 600 })
    const second = opening({ ticket: 'DEAL:900000003', order: 900_000_003, deal_type: 'SELL', entry: 'OUT_BY', volume_lots_hundredths: 6, commission_minor: -42, swap_minor: -5, profit_minor: -300, broker_time_unix: entry.broker_time_unix + 1_200 })
    const snapshot: DealsSnapshot = { ...DEALS, deals: [second, entry, first], orders: [] }
    const results = resultsOf(ok(proposeDaySync(input({ snapshot }))))
    expect(results.map((row) => [row.ticket, row.columns.profit_minor, row.columns.loss_minor, row.settles])).toEqual([
      ['DEAL:900000002', 1_172, 0, { row_ticket: 'DEAL:900000001' }],
      ['DEAL:900000003', 0, 347, { row_ticket: 'DEAL:900000001' }],
    ])
  })

  it('settles a #trade already in the journal by its ticket, naming its time', () => {
    const trade = makeTradeCard(ACCOUNT, { id: 'his-trade', mt5_ticket: 'DEAL:341997839', occurred_at: '2026-10-06T12:05:33+03:30' })
    const [win] = resultsOf(ok(proposeDaySync(input({ ticketed: [trade] }))))
    expect(win?.settles).toEqual({ card_id: 'his-trade', occurred_at: '2026-10-06T12:05:33+03:30' })
    expect(win?.choice).toBe('write')
  })

  it('writes a close alone when its opening deal was not read, and says which way it is missing', () => {
    const close = opening({ ticket: 'DEAL:900000009', position_id: 777, entry: 'OUT', profit_minor: 50 })
    const unread = resultsOf(ok(proposeDaySync(input({ snapshot: { ...DEALS, deals: [close], orders: [] } }))))
    expect(unread.map((row) => [row.settles, row.choice])).toEqual([[{ opening: 'unread' }, 'write']])

    // Opened yesterday, read in the three-day window, and on no card: unrecorded, on its own day.
    const yesterday = opening({ ticket: 'DEAL:900000008', position_id: 777, broker_time_unix: BROKER_MIDNIGHT - 36_000 })
    const unrecorded = resultsOf(ok(proposeDaySync(input({ snapshot: { ...DEALS, deals: [yesterday, close], orders: [] } }))))
    expect(unrecorded.map((row) => row.settles)).toEqual([{ opening: 'unrecorded', day: '2026-10-05' }])
  })

  /**
   * **An unrecorded opening unticks its result** (owner's ruling, 23B-2). Written now, the result could never be
   * linked — `settles_card_id` is write-once (D-335) — so it starts on skip and he syncs the opening's day first. An
   * `unread` opening is not this case: nothing he could sync would bring it into the read, and D-335 accepted it.
   */
  it('starts a close on skip when its opening deal was read on another day and no #trade holds it', () => {
    const close = opening({ ticket: 'DEAL:900000009', position_id: 777, entry: 'OUT', profit_minor: 50 })
    const yesterday = opening({ ticket: 'DEAL:900000008', position_id: 777, broker_time_unix: BROKER_MIDNIGHT - 36_000 })
    const [row] = resultsOf(ok(proposeDaySync(input({ snapshot: { ...DEALS, deals: [yesterday, close], orders: [] } }))))
    expect([row?.settles, row?.choice]).toEqual([{ opening: 'unrecorded', day: '2026-10-05' }, 'skip'])
  })

  it('is "already synced" once a live #result holds its ticket', () => {
    const held = makeCardOfKind(ACCOUNT, CARD_KINDS.RESULT, { id: 'r', mt5_ticket: 'DEAL:342001982', profit_minor: 519, loss_minor: 0 })
    const proposal = ok(proposeDaySync(input({ ticketed: [held] })))
    expect(resultsOf(proposal).map((row) => row.ticket)).toEqual(['DEAL:342133428'])
    expect(proposal.synced).toContainEqual({ ticket: 'DEAL:342001982', kind: 'RESULT' })
  })

  it('refuses a fee by name rather than netting without it', () => {
    const [, close] = POSITION_385781746
    const snapshot: DealsSnapshot = { ...DEALS, deals: [{ ...close, fee_minor: -10 }], orders: [] }
    expect(ok(proposeDaySync(input({ snapshot }))).refused).toEqual([
      { ticket: close.ticket, symbol: 'XAUUSD', refusal: { reason: 'fee-charged', fee_minor: -10 } },
    ])
  })

  /**
   * **A #result he typed unticks the row — by the same net, or by time — and offers no link** (D-310 cut the result's
   * link fill). Two branches, tested apart (`scope-warden`): money would be counted twice otherwise.
   */
  describe('beside a #result he typed', () => {
    const typed = (overrides: Partial<Card>) =>
      makeCardOfKind(ACCOUNT, CARD_KINDS.RESULT, { id: 'typed', day: DAY, mt5_ticket: null, ...overrides })

    it('unticks the row with the same net, however far apart in time', () => {
      const card = typed({ profit_minor: 519, loss_minor: 0, occurred_at: '2026-10-06T23:40:00+03:30' })
      const [win] = resultsOf(ok(proposeDaySync(input({ dayCards: [card] }))))
      expect([win?.choice, win?.twin?.card_id, win?.link]).toEqual(['skip', 'typed', null])
    })

    it('unticks the row within fifteen minutes, whatever its amount', () => {
      const card = typed({ profit_minor: 0, loss_minor: 100, occurred_at: '2026-10-06T12:20:00+03:30' })
      const [win] = resultsOf(ok(proposeDaySync(input({ dayCards: [card] }))))
      expect([win?.choice, win?.twin?.card_id]).toEqual(['skip', 'typed'])
    })

    it('unticks one row only: a second close of the same net stays ticked (data-integrity-reviewer)', () => {
      const close = (ticket: string, offset: number) =>
        opening({ ticket, order: Number(ticket.slice(5)), position_id: Number(ticket.slice(5)), entry: 'OUT', profit_minor: 107, broker_time_unix: BROKER_MIDNIGHT + 43_200 + offset })
      const snapshot: DealsSnapshot = { ...DEALS, deals: [close('DEAL:900000041', 0), close('DEAL:900000042', 3_600)], orders: [] }
      const card = typed({ profit_minor: 100, loss_minor: 0, occurred_at: '2026-10-06T23:40:00+03:30' })
      const results = resultsOf(ok(proposeDaySync(input({ snapshot, dayCards: [card] }))))
      expect(results.map((row) => [row.ticket, row.choice])).toEqual([['DEAL:900000041', 'skip'], ['DEAL:900000042', 'write']])
    })

    it('never matches a flat close by its zero alone', () => {
      const flat = opening({ ticket: 'DEAL:900000043', position_id: 43, entry: 'OUT', profit_minor: 7 })
      const card = typed({ profit_minor: 0, loss_minor: 0, occurred_at: '2026-10-06T23:40:00+03:30' })
      const [row] = resultsOf(ok(proposeDaySync(input({ snapshot: { ...DEALS, deals: [flat], orders: [] }, dayCards: [card] }))))
      expect([row?.columns.profit_minor, row?.columns.loss_minor, row?.choice]).toEqual([0, 0, 'write'])
    })

    it('is no twin on another amount and another time, or once it holds a ticket', () => {
      const far = typed({ profit_minor: 0, loss_minor: 100, occurred_at: '2026-10-06T23:40:00+03:30' })
      const ticketed = typed({ id: 't2', profit_minor: 519, loss_minor: 0, mt5_ticket: 'DEAL:1' })
      const results = resultsOf(ok(proposeDaySync(input({ dayCards: [far, ticketed] }))))
      expect(results.every((row) => row.twin === null && row.choice === 'write')).toBe(true)
    })
  })
})
