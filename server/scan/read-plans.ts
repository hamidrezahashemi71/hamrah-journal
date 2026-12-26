import { ownExpiryMs } from '../../shared/plan-cancel.ts'
import { brokerUnixOfStamp } from '../../shared/broker-clock.ts'
import { definitionFor } from '../../shared/instrument-definition.ts'
import { parsePriceToScaled } from '../../shared/price.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { isLiveAt, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { MAIN_PLAY_NAME, NO_SETUP_ID, type Setup } from '../../shared/schemas/setup.ts'
import type { PlanFacts, Played } from '../../shared/scan/facts.ts'
import { hasTwoParts, secondHalfOf } from '../../shared/schemas/plan-parts.ts'
import type { Db } from '../db/connection.ts'
import { isPlan } from '../domain/day-review/input.ts'
import { writtenOffsetOf } from '../plan-lapse/pass.ts'
import { getCard } from '../repository/cards.ts'
import { listOrdersOfPlans, listUnendedOrders } from '../repository/executor-orders.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listOpenPlans } from '../repository/open-plans.ts'

/**
 * **The account's open #plans, any day, as figures** (SCAN-1 commit 4, D-1194; the plan's §1.6) — `listOpenPlans`, the one
 * definition «ثبت معامله» and the executor read, filtered to the plan kind by the registry (`isPlan`); each with its order's
 * state as CHART-1 reads it — live first, then the latest (`listOrdersOfPlans`, `isLiveAt`); its play as a name and a
 * version, never a play's rules. No reason, scenario label or checklist of his is read into a fact (§6).
 * And a plan sent as two halves for as long as an order of it is live (`stillWaiting`).
 */
export function openPlansOf(db: Db, account: Account, spot: { readonly nowMs: number }, plays: ReadonlyMap<string, Played>, signalTimes: ReadonlyMap<string, number | null>): PlanFacts[] {
  const plans = inHisOrder(listOpenPlans(db, account.id).filter(isPlan), stillWaiting(db, account.id, spot.nowMs))
  const instruments = listInstruments(db, account.id)
  const orders = listOrdersOfPlans(db, plans.map((plan) => plan.id))
  return plans.flatMap((plan) => {
    if (plan.ref === null || plan.symbol === null || plan.direction === null) return [] // nothing a reader could hold it by
    const priceScale = definitionFor(instruments, plan.symbol)?.price_scale ?? null
    const own = orders.filter((order) => order.plan_card_id === plan.id)
    const order = own.find((one) => isLiveAt(one, spot.nowMs)) ?? own[0] ?? null
    return [{
      ref: plan.ref, symbol: plan.symbol, side: plan.direction, entryType: plan.entry_type, orderType: plan.order_type, priceScale,
      entryScaled: plan.entry_price_scaled, stopScaled: plan.stop_price_scaled, targetScaled: plan.target_price_scaled,
      lotsHundredths: plan.volume_lots_hundredths, riskPctBp: plan.risk_pct_bp, expiryBrokerTime: expiryOf(db, account, plan),
      structuralCancelScaled: plan.structural_cancel_price_scaled, invalidation: invalidationOf(plan),
      play: plan.setup_id === null ? null : (plays.get(plan.setup_id) ?? null), planSource: plan.plan_source,
      fromSignalBrokerTime: signalTimes.get(plan.id) ?? null, writtenAtMs: Date.parse(plan.created_at),
      executor: order === null ? null : executorOf(order, priceScale, spot.nowMs),
      target2Scaled: plan.target2_price_scaled, halves: halvesOf(plan, order, own, priceScale, spot.nowMs),
    }]
  })
}

/**
 * **The plans sent as two halves with an order still live, open or not** (PLAN-PARTS-2, D-1247): a half filled and recorded takes its
 * plan off the open list while the other waits in MetaTrader. The card's own rule (`halfWaits`, `CardList.tsx`; D-1239), so a plan
 * sent as one order is never here. A deleted plan has no card to say.
 */
function stillWaiting(db: Db, accountId: string, nowMs: number): Card[] {
  const live = listUnendedOrders(db, accountId).filter((order) => order.part !== null && isLiveAt(order, nowMs))
  return [...new Set(live.map((order) => order.plan_card_id))].flatMap((id) => (id === null ? [] : (getCard(db, id) ?? []))).filter(isPlan)
}

/** The open plans as `listOpenPlans` orders them, a waiting one that has left it put where it stood: by its moment, its place, its id. */
function inHisOrder(open: readonly Card[], waiting: readonly Card[]): readonly Card[] {
  const gone = waiting.filter((plan) => !open.some((one) => one.id === plan.id))
  if (gone.length === 0) return open
  return [...open, ...gone].sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at) || a.sort_index - b.sort_index || (a.id < b.id ? -1 : 1))
}

/** A two-target plan's halves (PLAN-PARTS-2, D-1244), each with its order of the send `order` is of; a plan sent as one order has none by half. A plan sent as two that has lost its second target since keeps both orders, that half's target unknown. */
function halvesOf(plan: Card, order: ExecutorOrder | null, own: readonly ExecutorOrder[], priceScale: number | null, nowMs: number): PlanFacts['halves'] {
  if (!hasTwoParts(plan) && (order === null || order.part === null)) return null
  const send = order === null ? null : (order.part_of ?? order.id)
  const orderOf = (half: 1 | 2) => {
    const sent = own.find((one) => one.part === half && (one.part_of ?? one.id) === send)
    return sent === undefined ? null : executorOf(sent, priceScale, nowMs)
  }
  return [
    { half: 1, targetScaled: plan.target_price_scaled, lotsHundredths: plan.part1_lots_hundredths, executor: orderOf(1) },
    { half: 2, targetScaled: plan.target2_price_scaled, lotsHundredths: secondHalfOf(plan), executor: orderOf(2) },
  ]
}

/** Each play by its id: its name and version — the built-in «Main» by its name alone (HOUG-1, D-1026). */
export function playsOf(setups: readonly Setup[]): ReadonlyMap<string, Played> {
  return new Map(setups.flatMap((setup): [string, Played][] => {
    if (setup.id === NO_SETUP_ID) return [[setup.id, { name: MAIN_PLAY_NAME, version: null }]]
    return setup.name === null ? [] : [[setup.id, { name: setup.name, version: setup.version }]]
  }))
}

/** The plan's own «ساعت انقضا» on the broker's clock of the day it was written (PLAN-CANCEL-1A) — null without one or a clock. */
function expiryOf(db: Db, account: Account, plan: Card): number | null {
  const offset = writtenOffsetOf(db, account, plan.created_at)
  const at = ownExpiryMs(Date.parse(plan.created_at), plan.plan_expiry_broker_minute, offset)
  return at === null || offset === null ? null : Math.floor(at / 1000) + offset * 60
}

function invalidationOf(plan: Card): PlanFacts['invalidation'] {
  return plan.invalidation_kind === null || plan.invalidation_level_scaled === null ? null : { kind: plan.invalidation_kind, levelScaled: plan.invalidation_level_scaled }
}

function executorOf(order: ExecutorOrder, priceScale: number | null, nowMs: number): PlanFacts['executor'] {
  return {
    status: order.status, orderTicket: order.order_ticket, expiresBrokerTime: brokerUnixOfStamp(order.expires_broker),
    cancelPriceScaled: order.cancel_price === null || priceScale === null ? null : scaledOrNull(order.cancel_price, priceScale), mayBeLive: isLiveAt(order, nowMs),
  }
}

/** The order's cancel level is stored as its request file wrote it; one the account's scale cannot hold exactly is not printed. */
function scaledOrNull(decimal: string, priceScale: number): number | null {
  try {
    return parsePriceToScaled(decimal, priceScale)
  } catch {
    return null
  }
}
