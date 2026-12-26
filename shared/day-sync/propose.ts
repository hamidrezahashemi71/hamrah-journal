import { brokerClockFrom, brokerStampIso, measurementOf } from '../broker-clock.ts'
import { kindFilledFrom } from '../card-kinds/index.ts'
import { clockBasis, placeBy } from '../clock-history.ts'
import { cardsOfKind, linkCandidates } from '../card-kinds/link.ts'
import type { Card } from '../schemas/card.ts'
import type { DayOrder } from '../schemas/day-order.ts'
import { orderTypesOfRead, type OrderType } from '../schemas/order-type.ts'
import { sideOfDeal, type Deal } from '../schemas/deal.ts'
import { PendingTypeSchema, type TerminalOrder } from '../schemas/terminal.ts'
import { otherHalfWritten } from './renumber.ts'
import { orderPairsOf, unansweredHalves } from '../order-halves.ts'
import { pyramidsWhereReadable, readRefusalsOf } from '../refused-deals.ts'
import { planFillFor } from '../terminal-fill.ts'
import { tradeFillFor } from '../trade-fill.ts'
import { planLinksOf } from './plan-links.ts'
import { byStamp, planOf } from './propose-helpers.ts'
import { presentOf, stopColumnsOf, stopRows, stopsOfDeal, stopSourcesOf, type HeldDeal } from './stop-rows.ts'
import { deletedHolding, twinOf } from './look-alikes.ts'
import { planMatchOf } from './plan-match.ts'
import type { DaySyncProposal, RowColumns, RowRefusal, SyncedRow, SyncRow } from './proposal.ts'
import { withChoice } from './row-choice.ts'
import { balanceRowsOf } from './balance-rows.ts'
import { closureFactsOf, closureRows } from './closure-rows.ts'
import { resultRows } from './result-rows.ts'
import type { DaySyncInput, SyncInput } from './sync-input.ts'

/**
 * **The day sync's engine: one reading of MetaTrader, and the journal as it stands, in — the proposal out**
 * (day 23A-2, HAMRAH_DAY_SYNC_SPEC §3, D-310…D-313, D-321).
 *
 * Pure: no SQL, no clock, no `fs` (rule 8). It writes nothing: the preview shows its answer, and the apply
 * computes it again from a fresh read before anything becomes a row. It decides per row with the rules the
 * one-card fills already obey — `planFillFor` for a `#plan`, `tradeFillFor` for a `#trade` — so a synced card
 * and a filled card cannot disagree about a price, a scale or a cost.
 *
 * The rows are **`#plan` from a pending order, `#trade` from an opening deal and `#result` from a closing deal**
 * (D-310; results since 23B-1d, `result-rows.ts`). A row beside a card he typed may be linked to it, filling only its
 * blank columns (23B-1, D-311, D-323). A pending order that ended unfilled closes the plan holding it, or — with no
 * plan — is an unticked `#plan` row carrying its closure (23B-5, `closure-rows.ts`, D-359). A `#trade` row carries the
 * pyramid its deal is a leg of, as the deals alone say (5L-B2, `shared/pyramids.ts`) — a proposal he can refuse.
 */

export type { DaySyncInput, SyncInput }

export function proposeDaySync(input: DaySyncInput): DaySyncProposal {
  const { day, dayCards, ...facts } = input
  return proposeSync({ ...facts, inScope: (one) => one === day, scopeCards: dayCards })
}

export function proposeSync(input: SyncInput): DaySyncProposal {
  const { snapshot, instruments, binding } = input
  if (binding !== 'matching') return { ok: false, refusal: { reason: 'binding', binding } }

  /**
   * **A clock this read could not measure** (the market is closed: no quote moves on a weekend) places by the latest
   * measurement stored for this login, and every row says "clock assumed" with its date (D-380, superseding D-321
   * where a history exists). **Only with nothing stored is the whole sync refused** (D-321): which local day a deal
   * falls on is the broker's stamp less the offset, and nothing is guessed from nothing.
   */
  const basis = clockBasis(input.clockHistory, measurementOf(snapshot.clock))
  if (basis === null) {
    const clock = brokerClockFrom(snapshot.clock)
    const unmeasured = clock.state === 'measured' ? null : clock
    if (unmeasured === null) throw new Error('a measured clock always has the re-read quote it was measured from')
    return { ok: false, refusal: { reason: 'clock', clock: unmeasured.reason, detail: unmeasured.detail } }
  }
  /**
   * **Each stamp is placed by the offset valid on its own date** (owner's ruling; D-348, wired 23B-4): the kept history
   * with this read's measurement last. Before the first measurement, or between two that disagree, the earlier offset is
   * used and the row says the clock was assumed. A card already written is never re-dated — only new rows are placed.
   */
  const { history } = basis
  const login = snapshot.account.number
  const stopSources = stopSourcesOf(input.stopReads, history, login) // one history for the log and the deals (23C-2)
  const placed = (stamp: number) => placeBy(basis, stamp)
  const instantOf = (stamp: number): string => placed(stamp).instant
  const dayOf = (stamp: number): string => placed(stamp).day
  const assumedOf = (stamp: number): boolean => placed(stamp).assumed
  const isToday = (stamp: number): boolean => input.inScope(dayOf(stamp))
  /** A row's look-alikes: the cards filed on its own day — on the day sync, every card of the tab, as before. */
  const onDay = (cards: readonly Card[], day: string): Card[] => cards.filter((card) => card.day === day)

  const planKind = kindFilledFrom('ORDER', 'opening')
  const tradeKind = kindFilledFrom('DEAL', 'opening')
  const plans = planKind === null ? [] : cardsOfKind(input.ticketed, planKind.id)
  const planTickets = new Set(plans.map((card) => card.mt5_ticket))
  const handPlans = planKind === null ? [] : cardsOfKind(input.scopeCards, planKind.id).filter((card) => card.mt5_ticket === null)
  const deletedPlans = planKind === null ? [] : cardsOfKind(input.deletedTicketed, planKind.id)
  // His open plans holding no ticket, of any day: an order that is exactly one of them is that plan (`plan-match.ts`).
  const unplaced = planKind === null ? [] : cardsOfKind(input.openPlans, planKind.id).filter((card) => card.mt5_ticket === null)
  const matched = new Set<string>() // one plan is one order's: a second identical order is not offered it again

  const rows: SyncRow[] = []
  const planOrders = new Map<string, DayOrder>()
  const synced: SyncedRow[] = []
  const refused: RowRefusal[] = []
  const ended: DayOrder[] = []
  const closings: Deal[] = []
  const held: HeldDeal[] = []

  const executorOrders = new Set(input.executorTickets)
  const unanswered = unansweredHalves(input.orderPairs ?? [])
  for (const order of byStamp(snapshot.orders, (row) => row.setup_unix)) {
    if (planKind === null || unanswered.has(order.comment ?? '')) continue // a half's order is its plan's before the EA's answer is read too (D-1241)
    const pending = PendingTypeSchema.safeParse(order.placed_type)
    if (!pending.success) continue // a market order is an execution, never a plan (R-c, D-313)
    // The executor's order is its plan's (UX-9, D-1013): the newest send's are lent to the plan above; one before it ended before
    // the plan was sent again. Never a #plan row, never another plan's twin, and an unfilled end never closes it (M3).
    if (executorOrders.has(order.ticket)) {
      if (isToday(order.setup_unix)) synced.push({ ticket: order.ticket, kind: planKind.id })
      continue
    }
    const closure = closureFactsOf(order, placed)
    if (closure !== null) ended.push(order) // its plan's closure, judged on the day it ended (`closure-rows.ts`)
    if (closure !== null && planTickets.has(order.ticket)) continue
    if (!isToday(order.setup_unix)) continue
    const position = order.position_id === null ? null : `POSITION:${String(order.position_id)}`
    if (planTickets.has(order.ticket) || (position !== null && planTickets.has(position))) {
      synced.push({ ticket: order.ticket, kind: planKind.id })
      continue
    }
    if (order.direction === null || order.entry_scaled === null) {
      refused.push({ ticket: order.ticket, symbol: order.symbol, refusal: { reason: 'no-entry' } })
      continue
    }
    const terminalOrder: TerminalOrder = {
      ticket: order.ticket, pending_type: pending.data, trigger_scaled: null, symbol: order.symbol,
      direction: order.direction, volume_lots_hundredths: order.volume_lots_hundredths, price_scale: order.price_scale,
      entry_scaled: order.entry_scaled, stop_scaled: order.stop_scaled, target_scaled: order.target_scaled,
    }
    const outcome = planFillFor(terminalOrder, 'ORDER', instruments)
    if (!outcome.ok) {
      refused.push({ ticket: order.ticket, symbol: order.symbol, refusal: outcome.refusal })
      continue
    }
    const { fill } = outcome
    planOrders.set(order.ticket, order)
    const occurredAt = instantOf(order.setup_unix)
    const day = dayOf(order.setup_unix)
    const own = planMatchOf(fill.seed, unplaced.filter((card) => !matched.has(card.id)))
    if (own !== null) matched.add(own.id)
    rows.push(withChoice(
      {
        ticket: order.ticket, kind: planKind.id, day, symbol: order.symbol, broker_time: brokerStampIso(order.setup_unix), scale: fill.scale,
        clock_assumed: assumedOf(order.setup_unix),
        columns: { ...fill.seed, plan_source: fill.plan_source, mt5_ticket: fill.mt5_ticket, occurred_at: occurredAt },
        plan: null, closure: closure === null ? null : { state: closure.state, broker_time: closure.broker_time, closed_at: closure.closed_at },
        add: null,
      },
      own !== null ? { twin: own, exact: true } : { twin: twinOf(fill.seed, occurredAt, onDay(handPlans, day)), exact: false },
      deletedHolding(deletedPlans, [order.ticket, ...(position === null ? [] : [position])]),
      null,
    ))
  }

  const openingOrders = new Map(snapshot.opening_orders.map((order) => [order.order, order]))
  const orderTypeOfDeal = orderTypesOfRead(snapshot.orders) // how each deal's order was placed (0069, GREEN-4): this read's word
  const orderTypeColumn = (type: OrderType | null): Pick<RowColumns, 'order_type'> => (type === null ? {} : { order_type: type }) // unknown is not written
  const tradeTickets = tradeKind === null ? [] : cardsOfKind(input.ticketed, tradeKind.id).flatMap((card) => card.mt5_ticket ?? [])
  const handTrades = tradeKind === null ? [] : cardsOfKind(input.scopeCards, tradeKind.id).filter((card) => card.mt5_ticket === null)
  const deletedTrades = tradeKind === null ? [] : cardsOfKind(input.deletedTicketed, tradeKind.id)
  const typedOpenPlans = tradeKind === null ? [] : linkCandidates(input.openPlans, tradeKind.id).filter((card) => card.mt5_ticket === null)
  /**
   * Which pyramid each position is a leg of, from every deal of the read — never only the day's, so a leg whose
   * pyramid began yesterday is still numbered (5L-B2). Unknown where the read does not hold the pyramid's first leg.
   */
  const pyramids = pyramidsWhereReadable(snapshot, orderPairsOf(input.orderPairs ?? [], snapshot.orders)) // unknown beside a deal the connector refused (D-518)
  const openedAt = new Map(snapshot.deals.filter((one) => sideOfDeal(one.entry) === 'opening').map((one) => [one.ticket, one.broker_time_unix]))

  for (const deal of byStamp(snapshot.deals, (row) => row.broker_time_unix)) {
    if (tradeKind === null || !isToday(deal.broker_time_unix)) continue
    // Which side of a position the deal is, by its own entry and nothing else (`sideOfDeal`, 23B-1c). A closing
    // deal waits until every opening deal is a row, so its `#result` can name the trade it settles (23B-1d); a
    // reversal is neither side, and is refused by name rather than counted as a close it only half is.
    const side = sideOfDeal(deal.entry)
    if (side === null) {
      refused.push({ ticket: deal.ticket, symbol: deal.symbol, refusal: { reason: 'not-an-opening-deal', entry: deal.entry } })
      continue
    }
    if (side === 'closing') {
      closings.push(deal)
      continue
    }
    // Handed the placed offset itself, so the fill's instant and the row's are one placement (23B-5, D-358).
    const outcome = tradeFillFor(deal, openingOrders.get(deal.order) ?? null, instruments, placed(deal.broker_time_unix), tradeTickets)
    if (!outcome.ok) {
      if (outcome.refusal.reason === 'ticket-taken') {
        synced.push({ ticket: deal.ticket, kind: tradeKind.id })
        const card = cardsOfKind(input.ticketed, tradeKind.id).find((one) => one.mt5_ticket === deal.ticket)
        if (card !== undefined) held.push({ deal, card }) // its blank stops may still be filled (23C-2)
      } else refused.push({ ticket: deal.ticket, symbol: deal.symbol, refusal: outcome.refusal })
      continue
    }
    const { fill } = outcome
    const occurredAt = instantOf(deal.broker_time_unix)
    const day = dayOf(deal.broker_time_unix)
    // "Stop when set" over the order's own (the same when only the order answers), and the two shown-only pairs (23C-2).
    const stops = stopColumnsOf(stopsOfDeal(deal, openingOrders.get(deal.order), fill.scale, day, login, stopSources), fill.seed).columns
    const leg = pyramids.get(deal.position_id)
    const pyramid = leg?.state === 'leg' ? { pyramid_id: leg.pyramid_id, leg_index: leg.leg_index } : {}
    const began = leg?.state === 'leg' && leg.leg_index > 1 ? openedAt.get(leg.pyramid_id) : undefined
    rows.push(withChoice(
      {
        ticket: deal.ticket, kind: tradeKind.id, day, symbol: deal.symbol, broker_time: fill.broker_time, scale: fill.scale,
        clock_assumed: assumedOf(deal.broker_time_unix),
        columns: {
          ...fill.seed, ...presentOf(stops), mt5_ticket: fill.mt5_ticket, commission_minor: fill.commission_minor, swap_minor: fill.swap_minor,
          mt5_broker_time: fill.broker_time, mt5_position_ticket: `POSITION:${String(fill.position_id)}`, occurred_at: occurredAt, ...pyramid,
          ...orderTypeColumn(orderTypeOfDeal(deal.order)),
        },
        plan: planOf(fill, plans, planOrders), closure: null,
        add: leg?.state === 'leg' && began !== undefined ? { leg_index: leg.leg_index, began_broker_time: brokerStampIso(began), ...otherHalfWritten(leg, deal.position_id, pyramids, input.ticketed) } : null,
      },
      { twin: twinOf(fill.seed, occurredAt, onDay(handTrades, day)), exact: false },
      deletedHolding(deletedTrades, [fill.mt5_ticket]),
      twinOf(fill.seed, occurredAt, onDay(typedOpenPlans, day)),
    ))
  }

  const resultKind = kindFilledFrom('DEAL', 'closing')
  if (resultKind !== null && tradeKind !== null) {
    const results = resultRows({
      resultKind: resultKind.id, tradeKind: tradeKind.id, closings, deals: snapshot.deals, instruments,
      ticketed: input.ticketed, scopeCards: input.scopeCards, deletedTicketed: input.deletedTicketed,
      tradeRows: cardsOfKind(rows, tradeKind.id), instantOf, dayOf, assumedOf, openedOn: input.openedOn ?? null,
    })
    rows.push(...results.rows)
    synced.push(...results.synced)
    refused.push(...results.refused)
  }

  const operations = balanceRowsOf(input, placed) // deposits and withdrawals (23B-4)
  rows.push(...operations.rows)
  synced.push(...operations.synced)

  refused.push(...readRefusalsOf(snapshot)) // what the connector itself refused, by ticket: an order, or a deal with its position (D-518)

  const closed = closureRows({
    ended, plans, closedPlanIds: new Set(input.closedPlanIds), openPlanIds: new Set(input.openPlans.map((card) => card.id)),
    placed, inScope: input.inScope,
  })
  synced.push(...closed.synced)
  const stops = stopRows({ held, openingOrders, instruments, sources: stopSources, login, storedClock: basis.storedFrom !== null })
  return { ok: true, rows, synced, refused, closures: closed.closures, stops, plan_links: planLinksOf(held, plans, planOrders), clock_from: basis.storedFrom }
}

