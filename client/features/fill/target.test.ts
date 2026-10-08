import { describe, expect, it } from 'vitest'

import { CardSchema, type Card } from '../../../shared/schemas/card.ts'
import type { TradeFill } from '../../../shared/trade-fill.ts'
import { dealFillTargetFor, planForDeal } from './target.ts'

/**
 * **Which `#plan` a deal belongs to** (day 21B) — the match that makes §13.2's slippage cost nothing.
 *
 * His own 2026-10-06 journal is the fixture, because it holds both shapes the match has to handle: a plan
 * filled from an **open position** (`POSITION:385816903`, written 15:21) and one filled from a **pending
 * order** (`ORDER:385836186`, written 15:48, whose order later left the terminal without ever filling).
 *
 * Expected values by hand: deal `342074340` carries `position_id` and `order` both `385816903`, so it
 * matches the first plan. Nothing in the journal matches the second, because it never became a deal.
 */

const ids = {
  account: '0195b0d3-4a1e-7000-8000-00000000000a',
  byPosition: '0195b0d3-4a1e-7000-8000-00000000000b',
  byOrder: '0195b0d3-4a1e-7000-8000-00000000000c',
  trade: '0195b0d3-4a1e-7000-8000-00000000000d',
  otherAccount: '0195b0d3-4a1e-7000-8000-00000000000e',
}

function card(over: Record<string, unknown>): Card {
  return CardSchema.parse({
    id: ids.byPosition,
    account_id: ids.account,
    kind: 'PLAN',
    day: '2026-10-06',
    occurred_at: '2026-10-06T15:21:00+03:30',
    timeframe: null,
    body: '',
    profit_minor: null,
    loss_minor: null,
    sort_index: 0,
    created_at: '2026-10-06T15:21:00+03:30',
    updated_at: '2026-10-06T15:21:00+03:30',
    ...over,
  })
}

const PLAN_ON_THE_POSITION = card({
  id: ids.byPosition,
  symbol: 'XAUUSD',
  mt5_ticket: 'POSITION:385816903',
  plan_source: 'OPEN_POSITION',
})

const PLAN_ON_THE_ORDER = card({
  id: ids.byOrder,
  symbol: 'XAUUSD',
  mt5_ticket: 'ORDER:385836186',
  plan_source: 'PENDING_ORDER',
})

/**
 * The deal that opened the position the first plan describes: 0.15 lot at 4173.53, commission −1.13.
 *
 * Its stop and target are **null**, which is his own history: the order that opened this one is not among
 * the ones whose stop was read off his History tab, and nothing here invents a figure for it (21C).
 */
const fill = (over: Partial<TradeFill> = {}): TradeFill => ({
  seed: {
    symbol: 'XAUUSD',
    direction: 'LONG',
    entry_price_scaled: 417_353,
    volume_lots_hundredths: 15,
    stop_price_scaled: null,
    target_price_scaled: null,
  },
  mt5_ticket: 'DEAL:342074340',
  position_id: 385_816_903,
  order: 385_816_903,
  commission_minor: -113,
  swap_minor: 0,
  broker_time: '2026-10-06T14:46:13',
  occurred_at: '2026-10-06T15:16:13+03:30',
  clock_assumed: false,
  scale: 100,
  ...over,
})

describe('planForDeal', () => {
  it('finds the plan filled from the position this deal opened', () => {
    expect(planForDeal(fill(), [PLAN_ON_THE_POSITION, PLAN_ON_THE_ORDER])?.id).toBe(ids.byPosition)
  })

  /**
   * **A plan filled from a pending ORDER, matched on the deal's own `order` field** — never by assuming
   * MT5 numbers a position after the order that opened it. Here the two numbers deliberately **differ**,
   * which is the case that would break a match built on that assumption.
   */
  it('finds the plan filled from the order that produced this deal', () => {
    const matched = planForDeal(fill({ position_id: 999_000_111, order: 385_836_186 }), [
      PLAN_ON_THE_POSITION,
      PLAN_ON_THE_ORDER,
    ])
    expect(matched?.id).toBe(ids.byOrder)
  })

  it('answers null when no plan holds either number', () => {
    expect(planForDeal(fill({ position_id: 1, order: 2 }), [PLAN_ON_THE_POSITION, PLAN_ON_THE_ORDER])).toBeNull()
  })

  it('answers null when the journal has no plans at all', () => {
    expect(planForDeal(fill(), [])).toBeNull()
  })

  /**
   * **A `#trade` is never the match, even holding the same ticket.** D-235 permits a plan and a trade to
   * share one, and `linkedFrom` is what says a trade is recorded from a PLAN — so only a plan can be the
   * answer. Without that, a trade already recorded from this position could become its own source.
   */
  it('never matches a card of the wrong kind, even on the same ticket', () => {
    const tradeOnTheSamePosition = card({
      id: ids.trade,
      kind: 'TRADE',
      symbol: 'XAUUSD',
      mt5_ticket: 'POSITION:385816903',
    })
    expect(planForDeal(fill(), [tradeOnTheSamePosition])).toBeNull()
  })

  /**
   * The caller passes the cards of the day it is showing, which are one account's. **Account scope is
   * therefore the caller's**, and `planLinkRefusal` is what refuses a cross-account link at the write —
   * so this function does not repeat the check, and that is written down rather than assumed.
   */
  it('leaves the account check to the write, and says so here', () => {
    const elsewhere = card({ id: ids.otherAccount, account_id: ids.otherAccount, symbol: 'XAUUSD', mt5_ticket: 'POSITION:385816903' })
    expect(planForDeal(fill(), [elsewhere])?.id).toBe(ids.otherAccount)
  })
})

describe('dealFillTargetFor', () => {
  it('opens a #trade, with the kind read off the registry and the plan linked', () => {
    expect(dealFillTargetFor(fill(), [PLAN_ON_THE_POSITION])).toEqual({
      mode: 'deal-fill',
      kind: 'TRADE',
      fill: fill(),
      fromPlanCardId: ids.byPosition,
    })
  })

  it('opens the same form with no link when the journal has no matching plan', () => {
    const target = dealFillTargetFor(fill(), [])
    expect(target?.fromPlanCardId).toBeNull()
    expect(target?.fill.commission_minor).toBe(-113)
  })
})
