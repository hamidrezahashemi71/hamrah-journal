import { describe, expect, it } from 'vitest'

import { PlanPayloadSchema } from './plan.ts'
import { POSITION_COLUMN_NAMES } from './position.ts'
import { TradePayloadSchema } from './trade.ts'

describe('the PLAN payload', () => {
  it('accepts a body with a timeframe', () => {
    expect(
      PlanPayloadSchema.safeParse({ body: 'Buy the retest at 4394.12.', timeframe: 'M15' }).success,
    ).toBe(true)
  })

  /**
   * A plan with nothing but words is a real plan — the numbers arrive as he reads them off the
   * chart, and a form that refused to save until every box was full is a form he stops using.
   */
  it('accepts a plan with no position on it yet', () => {
    expect(PlanPayloadSchema.safeParse({ body: 'Waiting for London.', timeframe: null }).success).toBe(
      true,
    )
  })

  it('accepts the full position', () => {
    const parsed = PlanPayloadSchema.safeParse({
      body: '',
      timeframe: 'M15',
      symbol: 'XAUUSD',
      direction: 'LONG',
      entry_price_scaled: 439412,
      stop_price_scaled: 438941,
      target_price_scaled: 440354,
      volume_lots_hundredths: 4,
      risk_input_mode: 'PERCENT',
      risk_pct_bp: 100,
      balance_at_plan_minor: 1000000,
    })
    expect(parsed.success).toBe(true)
  })

  it('rejects money — a plan is not its result', () => {
    expect(PlanPayloadSchema.safeParse({ body: '', timeframe: null, profit_minor: 0 }).success).toBe(
      false,
    )
  })

  /**
   * **Not declared today**, so `CardSchema` forces the column NULL on every plan. Where a plan came
   * from is only a question once the MetaTrader fill can answer it; until then, leaving it out
   * keeps Zod stricter than the DDL, which is the direction that cannot lose data. The mirror of
   * `from_plan_card_id` on `#trade`, and the same test for the same reason.
   */
  it('does not declare plan_source, so every plan is hand-written by construction', () => {
    expect(Object.hasOwn(PlanPayloadSchema.shape, 'plan_source')).toBe(false)
    expect(
      PlanPayloadSchema.safeParse({ body: '', timeframe: null, plan_source: 'PENDING_ORDER' })
        .success,
    ).toBe(false)
  })
})

/**
 * **The symmetry Part 2 §10 is built on, asserted rather than asked for.**
 *
 * Intended on a plan, actual on a trade — and the later question, *"did I do what I said I would?"*,
 * is answerable only while the two carry the same columns. §10 says so in prose. `position.ts` makes
 * it one declaration, which is what actually holds it; this is the test that says so out loud, and
 * it is the one that fails if someone gives one kind a column and forgets the other.
 */
describe('#plan and #trade carry the same position', () => {
  it('declares every position column on both kinds', () => {
    for (const column of POSITION_COLUMN_NAMES) {
      expect(Object.hasOwn(PlanPayloadSchema.shape, column), `PLAN is missing ${column}`).toBe(true)
      expect(Object.hasOwn(TradePayloadSchema.shape, column), `TRADE is missing ${column}`).toBe(
        true,
      )
    }
  })

  /**
   * Both directions. The loop above would pass if a kind grew an *extra* position column the other
   * did not have, which is drift wearing the other hat.
   *
   * **They differ by exactly one field, and the test names it.** Until 11c′ this asserted identical
   * lists; declaring `from_plan_card_id` on `#trade` turned it red, as it should have. The link is
   * not part of the symmetry — it points from the trade to the plan and never back — so the honest
   * version of the rule is "identical, except for the link", written out rather than loosened to
   * "the position columns match", which would let any other extra field through unremarked.
   */
  it('gives the two kinds identical field lists, except that a trade names its plan', () => {
    expect(Object.keys(PlanPayloadSchema.shape).sort()).toEqual(
      Object.keys(TradePayloadSchema.shape)
        .filter((key) => key !== 'from_plan_card_id')
        .sort(),
    )
    expect(Object.hasOwn(PlanPayloadSchema.shape, 'from_plan_card_id')).toBe(false)
  })
})
