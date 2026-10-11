import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { makeCardOfKind, makeTradeCard } from '../../server/test-support/fixtures.ts'
import { clockBasis } from '../clock-history.ts'
import type { Card } from '../schemas/card.ts'
import { CARD_KINDS } from './index.ts'
import { planProposals } from './plan-proposal.ts'

/**
 * **The one-click "link to this plan"** (5L-B-fix, owner's ruling 2026-10-11): exactly one open, ticketless plan of his
 * on the trade's symbol, side and broker day — or nothing.
 *
 * The broker is at +03:00 and he is at +03:30, so the broker's 2026-10-06 runs from 00:30 to 00:30 on his clock: a plan
 * typed at 00:10 on the 7th is still that broker day's, and one typed at 00:10 on the 6th is the day before's.
 */
const ACCOUNT = 'acc00000-0000-4000-8000-000000000001'
const BASIS = clockBasis([{ broker_day: '2026-10-06', offset_minutes: 180 }], null)

const trade = (more: Partial<Card> = {}): Card => makeTradeCard(ACCOUNT, {
  id: 'trade-1', day: '2026-10-06', occurred_at: '2026-10-06T11:30:00+03:30', symbol: 'XAUUSD', direction: 'LONG',
  mt5_ticket: 'DEAL:800000001', mt5_broker_time: '2026-10-06T11:00:00', ...more,
})
const plan = (id: string, more: Partial<Card> = {}): Card => makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, {
  id, day: '2026-10-06', occurred_at: '2026-10-06T10:15:00+03:30', symbol: 'XAUUSD', direction: 'LONG', ...more,
})
const offered = (cards: readonly Card[], plans: readonly Card[]) => planProposals(cards, plans, BASIS).map((one) => [one.trade_id, one.plan_id])

describe('a plan is offered', () => {
  it('when exactly one open plan of his is on the trade’s symbol, side and broker day', () => {
    expect(planProposals([trade()], [plan('plan-1')], BASIS)).toEqual([{ trade_id: 'trade-1', plan_id: 'plan-1', plan_occurred_at: '2026-10-06T10:15:00+03:30' }])
  })

  it('whatever its volume, and however long before or after the entry it was written', () => {
    expect(offered([trade()], [plan('plan-1', { volume_lots_hundredths: 99, occurred_at: '2026-10-06T20:00:00+03:30' })])).toEqual([['trade-1', 'plan-1']])
  })

  it('by the broker’s day, not his: a plan typed after his midnight and before the broker’s', () => {
    expect(offered([trade()], [plan('plan-1', { day: '2026-10-07', occurred_at: '2026-10-07T00:10:00+03:30' })])).toEqual([['trade-1', 'plan-1']])
  })

  it('to each of two trades the one plan fits — he links one, and the plan is then no longer open', () => {
    const second = trade({ id: 'trade-2', mt5_ticket: 'DEAL:800000009' })
    expect(offered([trade(), second], [plan('plan-1')])).toEqual([['trade-1', 'plan-1'], ['trade-2', 'plan-1']])
  })
})

describe('nothing is offered', () => {
  it('with no plan, or with two that fit', () => {
    expect(offered([trade()], [])).toEqual([])
    expect(offered([trade()], [plan('plan-1'), plan('plan-2')])).toEqual([])
  })

  it('for a plan on another symbol or the other side', () => {
    expect(offered([trade()], [plan('plan-1', { symbol: 'EURUSD' })])).toEqual([])
    expect(offered([trade()], [plan('plan-1', { direction: 'SHORT' })])).toEqual([])
  })

  it('for a plan of another broker day — the day before on the broker’s clock though the same on his, or the day after', () => {
    expect(offered([trade()], [plan('plan-1', { occurred_at: '2026-10-06T00:10:00+03:30' })])).toEqual([])
    expect(offered([trade()], [plan('plan-1', { day: '2026-10-07', occurred_at: '2026-10-07T00:30:00+03:30' })])).toEqual([])
  })

  it('for a plan holding a ticket: that plan is its own order’s, and the ticket decides', () => {
    expect(offered([trade()], [plan('plan-1', { mt5_ticket: 'ORDER:900000010', plan_source: 'PENDING_ORDER' })])).toEqual([])
  })

  it('to a trade that already names its plan, or that holds no deal', () => {
    expect(offered([trade({ from_plan_card_id: 'plan-0' })], [plan('plan-1')])).toEqual([])
    expect(offered([trade({ mt5_ticket: null, mt5_broker_time: null })], [plan('plan-1')])).toEqual([])
  })

  it('to a card that is not a trade, or from one that is not a plan', () => {
    expect(offered([plan('plan-9', { mt5_ticket: 'ORDER:1', plan_source: 'PENDING_ORDER' })], [plan('plan-1')])).toEqual([])
    expect(offered([trade()], [trade({ id: 'trade-9', mt5_ticket: null, mt5_broker_time: null })])).toEqual([])
  })

  it('when the broker’s clock was never measured: its day cannot be placed, and nothing is guessed', () => {
    expect(planProposals([trade()], [plan('plan-1')], clockBasis([], null))).toEqual([])
  })
})

/** Rule 8, held for this one file (`scope-warden`): the broker's day comes from the basis it is handed, never a clock. */
it('reads no clock and no file', () => {
  const source = readFileSync(new URL('./plan-proposal.ts', import.meta.url), 'utf8')
  expect(source).not.toMatch(/Date\.now|new Date\(|node:|localDay/)
})
