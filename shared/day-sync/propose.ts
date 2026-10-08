import { brokerClockFrom, brokerStampIso, occurredAtFor } from '../broker-clock.ts'
import { kindFilledFrom } from '../card-kinds/index.ts'
import { cardsOfKind } from '../card-kinds/link.ts'
import { planForDeal } from '../deal-offers.ts'
import type { Card } from '../schemas/card.ts'
import type { DayOrder, OrderState } from '../schemas/day-order.ts'
import type { DealsSnapshot } from '../schemas/deal.ts'
import type { Instrument } from '../schemas/instrument.ts'
import { PendingTypeSchema, type TerminalOrder } from '../schemas/terminal.ts'
import { planFillFor, type Binding } from '../terminal-fill.ts'
import { localDay } from '../time.ts'
import { tradeFillFor, type TradeFill } from '../trade-fill.ts'
import type { DaySyncProposal, HandWrittenTwin, RowRefusal, SyncedRow, SyncRow } from './proposal.ts'

/**
 * **The day sync's engine: one reading of MetaTrader, and the journal as it stands, in — the proposal out**
 * (day 23A-2, HAMRAH_DAY_SYNC_SPEC §3, D-310…D-313, D-321).
 *
 * Pure: no SQL, no clock, no `fs` (rule 8). It writes nothing: the preview shows its answer, and the apply
 * computes it again from a fresh read before anything becomes a row. It decides per row with the rules the
 * one-card fills already obey — `planFillFor` for a `#plan`, `tradeFillFor` for a `#trade` — so a synced card
 * and a filled card cannot disagree about a price, a scale or a cost.
 *
 * This session's rows are **`#plan` from a pending order and `#trade` from an opening deal** (D-310). Results,
 * closures and links to hand-written cards are 23B's; what they would act on is counted, never written.
 */

export interface DaySyncInput {
  /** The tab he is on — the only day the sync acts on (§2). */
  readonly day: string
  readonly snapshot: DealsSnapshot
  readonly instruments: readonly Instrument[]
  readonly binding: Binding
  /** Every live card in the account that holds a ticket, of any kind — what is already synced. */
  readonly ticketed: readonly Card[]
  /** The day's live cards, for hand-written look-alikes. */
  readonly dayCards: readonly Card[]
}

/** How an order ended without filling: 23B-2's closures, counted here (D-310: no plan already dead). */
const ENDED: readonly OrderState[] = ['CANCELED', 'EXPIRED', 'REJECTED']

/**
 * A hand-written `#trade` this close to a deal may already be it (§4's "time within N minutes"). Fifteen, measured:
 * his own 2026-10-06 pair is the 0.15-lot deal at 15:16:13 and the `#trade` he typed at 15:22 — 5 min 47 s. A twin
 * only unticks a row, so a wider window costs him a tick, never a card.
 */
const TWIN_WINDOW_MS = 15 * 60 * 1000

export function proposeDaySync(input: DaySyncInput): DaySyncProposal {
  const { day, snapshot, instruments, binding } = input
  if (binding !== 'matching') return { ok: false, refusal: { reason: 'binding', binding } }

  /**
   * **An unmeasured clock refuses the whole sync** (D-321 — stricter than §2, named for his ruling). Which
   * local day a deal falls on is the broker's stamp less the offset; without the offset the day is unknown,
   * and a synced card needs a real instant. The one-card fill still works then (the day-21 fallback).
   */
  const clock = brokerClockFrom(snapshot.clock)
  if (clock.state !== 'measured') {
    return { ok: false, refusal: { reason: 'clock', clock: clock.reason, detail: clock.detail } }
  }
  const instantOf = (stamp: number): string => occurredAtFor(stamp, clock.offset_minutes)
  const isToday = (stamp: number): boolean => localDay(new Date(Date.parse(instantOf(stamp)))) === day

  const planKind = kindFilledFrom('ORDER')
  const tradeKind = kindFilledFrom('DEAL')
  const plans = planKind === null ? [] : cardsOfKind(input.ticketed, planKind.id)
  const planTickets = new Set(plans.map((card) => card.mt5_ticket))
  const handPlans = planKind === null ? [] : cardsOfKind(input.dayCards, planKind.id).filter((card) => card.mt5_ticket === null)

  const rows: SyncRow[] = []
  const planOrders = new Map<string, DayOrder>()
  const synced: SyncedRow[] = []
  const refused: RowRefusal[] = []
  let endedOrders = 0
  let closingDeals = 0

  for (const order of byStamp(snapshot.orders, (row) => row.setup_unix)) {
    if (planKind === null || !isToday(order.setup_unix)) continue
    const pending = PendingTypeSchema.safeParse(order.placed_type)
    if (!pending.success) continue // a market order is an execution, never a plan (R-c, D-313)
    if (ENDED.includes(order.state)) {
      endedOrders += 1
      continue
    }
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
    const twin = twinOf(fill.seed, occurredAt, handPlans)
    rows.push({
      ticket: order.ticket, kind: planKind.id, broker_time: brokerStampIso(order.setup_unix), scale: fill.scale,
      columns: { ...fill.seed, plan_source: fill.plan_source, mt5_ticket: fill.mt5_ticket, occurred_at: occurredAt },
      plan: null, twin, ticked: twin === null,
    })
  }

  const openingOrders = new Map(snapshot.opening_orders.map((order) => [order.order, order]))
  const tradeTickets = tradeKind === null ? [] : cardsOfKind(input.ticketed, tradeKind.id).flatMap((card) => card.mt5_ticket ?? [])
  const handTrades = tradeKind === null ? [] : cardsOfKind(input.dayCards, tradeKind.id).filter((card) => card.mt5_ticket === null)

  for (const deal of byStamp(snapshot.deals, (row) => row.broker_time_unix)) {
    if (tradeKind === null || !isToday(deal.broker_time_unix)) continue
    if (deal.entry !== 'IN') {
      closingDeals += 1
      continue
    }
    const outcome = tradeFillFor(deal, openingOrders.get(deal.order) ?? null, instruments, clock, tradeTickets)
    if (!outcome.ok) {
      if (outcome.refusal.reason === 'ticket-taken') synced.push({ ticket: deal.ticket, kind: tradeKind.id })
      else refused.push({ ticket: deal.ticket, symbol: deal.symbol, refusal: outcome.refusal })
      continue
    }
    const { fill } = outcome
    const occurredAt = instantOf(deal.broker_time_unix)
    const twin = twinOf(fill.seed, occurredAt, handTrades)
    rows.push({
      ticket: deal.ticket, kind: tradeKind.id, broker_time: fill.broker_time, scale: fill.scale,
      columns: {
        ...fill.seed, mt5_ticket: fill.mt5_ticket, commission_minor: fill.commission_minor, swap_minor: fill.swap_minor,
        mt5_broker_time: fill.broker_time, occurred_at: occurredAt,
      },
      plan: planOf(fill, plans, planOrders),
      twin,
      ticked: twin === null,
    })
  }

  for (const order of [...snapshot.orders_refused].sort((a, b) => a.ticket.localeCompare(b.ticket))) {
    refused.push({ ticket: order.ticket, symbol: order.symbol, refusal: { reason: order.reason, detail: order.detail } })
  }

  return { ok: true, rows, synced, refused, not_yet: { ended_orders: endedOrders, closing_deals: closingDeals } }
}

/**
 * Oldest first, by the broker's own stamp — the order he did things in, and the order they are written. Ties
 * break on the ticket, so the proposal (and its fingerprint) never depends on the order the connector listed
 * two rows of one second in (`data-integrity-reviewer`, 23A-2).
 */
function byStamp<T extends { readonly ticket: string }>(rows: readonly T[], stamp: (row: T) => number): T[] {
  return [...rows].sort((a, b) => stamp(a) - stamp(b) || a.ticket.localeCompare(b.ticket))
}

/**
 * **The plan a deal is recorded from, by ticket only** — a live card first (`planForDeal`, the one-card
 * fill's own rule), else a plan row of this sync whose order produced the deal. Never by price or time.
 */
function planOf(
  fill: TradeFill,
  plans: readonly Card[],
  planOrders: ReadonlyMap<string, DayOrder>,
): SyncRow['plan'] {
  const card = planForDeal(fill, plans)
  if (card !== null) return { card_id: card.id }
  for (const [ticket, order] of planOrders) {
    if (ticket === `ORDER:${String(fill.order)}` || order.position_id === fill.position_id) return { row_ticket: ticket }
  }
  return null
}

/**
 * **A card he wrote by hand that may already be this row** (§4): of the row's own kind, holding no ticket, same
 * symbol, side and volume, within fifteen minutes. Asked for `#trade` rows and `#plan` rows alike — his own
 * 2026-10-06 example is a typed PLAN beside a typed TRADE (`data-integrity-reviewer` found plans unasked,
 * 23A-2). It is NAMED and the row is left unticked — never linked, never overwritten; linking is 23B-1's (D-311).
 */
function twinOf(
  seed: Pick<Card, 'symbol' | 'direction' | 'volume_lots_hundredths'>,
  occurredAt: string,
  handWritten: readonly Card[],
): HandWrittenTwin | null {
  const at = Date.parse(occurredAt)
  const twin = handWritten.find(
    (card) =>
      card.symbol === seed.symbol &&
      card.direction === seed.direction &&
      card.volume_lots_hundredths === seed.volume_lots_hundredths &&
      Math.abs(Date.parse(card.occurred_at) - at) <= TWIN_WINDOW_MS,
  )
  return twin === undefined ? null : { card_id: twin.id, occurred_at: twin.occurred_at, updated_at: twin.updated_at }
}

