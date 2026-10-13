import { describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import { CardSchema, type Card } from '../../../shared/schemas/card.ts'
import { recordTargetFor, seedFrom } from './record.ts'

/**
 * What "Record the trade" opens with. Expected values written by hand (SPEC.md §6), not read back out
 * of the function: the whole claim is *which* columns cross from the plan and which do not.
 */

const ids = {
  account: '0195b0d3-4a1e-7000-8000-00000000000a',
  plan: '0195b0d3-4a1e-7000-8000-00000000000b',
}

function card(over: Record<string, unknown>): Card {
  return CardSchema.parse({
    id: ids.plan,
    account_id: ids.account,
    kind: 'PLAN',
    day: '2026-09-13',
    occurred_at: '2026-09-13T09:30:00+03:30',
    timeframe: null,
    body: '',
    profit_minor: null,
    loss_minor: null,
    sort_index: 0,
    created_at: '2026-09-13T09:30:00+03:30',
    updated_at: '2026-09-13T09:30:00+03:30',
    ...over,
  })
}

describe('seedFrom — the plan as a starting point', () => {
  /** And, since 0030 (PLAN-1), the setup he meant to take it with: both kinds declare it, so it is carried with no edit here. */
  it('carries the prices, side, size, instrument, timeframe and setup of a full plan', () => {
    const plan = card({
      body: 'فروش در مقاومت لندن',
      timeframe: 'M15',
      setup_id: 'SP2L@1.0',
      scenario_group_id: '5c3e0000-0000-4000-8000-000000000001',
      scenario_label: 'Sell high',
      symbol: 'XAUUSD',
      direction: 'SHORT',
      entry_price_scaled: 439_412,
      stop_price_scaled: 439_912,
      target_price_scaled: 438_000,
      volume_lots_hundredths: 8,
      risk_input_mode: 'PERCENT',
      risk_pct_bp: 50,
      balance_at_plan_minor: 1_000_000,
    })

    expect(seedFrom(plan, CARD_KINDS.TRADE)).toEqual({
      timeframe: 'M15',
      symbol: 'XAUUSD',
      direction: 'SHORT',
      entry_price_scaled: 439_412,
      stop_price_scaled: 439_912,
      target_price_scaled: 438_000,
      volume_lots_hundredths: 8,
      setup_id: 'SP2L@1.0',
    })
    // The group, its label and the analysis are the plan's alone: an execution is not an alternative to anything.
    expect(Object.keys(seedFrom(plan, CARD_KINDS.TRADE)).filter((column) => column.startsWith('scenario') || column === 'analysis_card_id')).toEqual([])
  })

  /**
   * Nothing he intended is written into the columns that record what happened: not the notes (the
   * reasoning, not the fill), not the percentage (a trade's is what *its* size came to, D-113), not
   * the frozen balance (the server's, D-087), and not a link (the dialog's, on create).
   */
  it('never carries the notes, the risk percentage, the frozen balance or a link', () => {
    const seed = seedFrom(
      card({ body: 'reasoning', symbol: 'XAUUSD', risk_pct_bp: 50, risk_input_mode: 'MONEY', balance_at_plan_minor: 1 }),
      CARD_KINDS.TRADE,
    )

    for (const column of ['body', 'risk_pct_bp', 'risk_input_mode', 'balance_at_plan_minor', 'from_plan_card_id', 'id']) {
      expect(seed, column).not.toHaveProperty(column)
    }
  })

  /**
   * **The ticket never crosses** (day 21, D-233).
   *
   * Both kinds declare `mt5_ticket` from this session on, so this is the column that would have been
   * carried by default — and carrying it is the one thing D-233 forbids: a prefix is written once, at the
   * connector boundary, from the MT5 function the value came from. A `#trade` holding its plan's
   * `POSITION:` ticket would be claiming to have been filled from a position, in a **write-once** column
   * the create route accepts, with no way to correct it afterwards.
   *
   * A trade's ticket is the opening deal, `DEAL:<n>`, and it comes from the deal fill or from nowhere.
   */
  it('never carries the plan’s MetaTrader ticket into the trade', () => {
    const filled = card({
      symbol: 'XAUUSD',
      direction: 'LONG',
      entry_price_scaled: 439_412,
      mt5_ticket: 'POSITION:385816903',
      plan_source: 'OPEN_POSITION',
    })

    expect(filled.mt5_ticket).toBe('POSITION:385816903')
    expect(seedFrom(filled, CARD_KINDS.TRADE)).not.toHaveProperty('mt5_ticket')
  })

  /** scope-warden's edge case: a partial plan must not come back with the gaps filled in. */
  it('carries an empty column as empty, and invents nothing', () => {
    const plan = card({ symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 439_412 })

    expect(seedFrom(plan, CARD_KINDS.TRADE)).toEqual({
      timeframe: null,
      symbol: 'XAUUSD',
      direction: 'LONG',
      entry_price_scaled: 439_412,
      stop_price_scaled: null,
      target_price_scaled: null,
      volume_lots_hundredths: null,
      setup_id: null,
    })
  })
})

describe('recordTargetFor', () => {
  it('opens a trade for a plan, recorded from that plan', () => {
    const plan = card({})
    expect(recordTargetFor(plan)).toEqual({ mode: 'record', kind: 'TRADE', from: plan })
  })

  it('offers nothing for a card nothing is recorded from', () => {
    expect(recordTargetFor(card({ kind: 'NOTE' }))).toBeNull()
  })
})
