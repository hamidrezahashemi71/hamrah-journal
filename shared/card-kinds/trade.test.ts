import { describe, expect, it } from 'vitest'

import { TradePayloadSchema } from './trade.ts'

describe('the TRADE payload', () => {
  it('accepts a body with a timeframe', () => {
    expect(TradePayloadSchema.safeParse({ body: 'Long 1.0850, stop 1.0820.', timeframe: 'H1' }).success).toBe(
      true,
    )
  })

  it('accepts no timeframe — the column is nullable', () => {
    expect(TradePayloadSchema.safeParse({ body: 'Long.', timeframe: null }).success).toBe(true)
  })

  it('rejects a timeframe that is not on the list', () => {
    expect(TradePayloadSchema.safeParse({ body: '', timeframe: 'H2' }).success).toBe(false)
  })

  it('rejects money — a trade is not its result', () => {
    expect(TradePayloadSchema.safeParse({ body: '', timeframe: null, loss_minor: 0 }).success).toBe(
      false,
    )
  })

  /**
   * **The link to a plan is not declared yet, and that is what keeps D-091 unreachable.**
   *
   * The column exists in the DDL and a trade is the only kind whose CHECK permits it. D-091's
   * other half — that a trade may link only to a card whose kind is PLAN, in the same account —
   * is an application-layer rule a CHECK cannot express, and it is not built. It does not need to
   * be, because D-015's rule forces a column NULL on every row of a kind whose payload schema
   * does not declare it: **nothing can write the link.**
   *
   * That argument is only as good as the premise, so the premise is a test. The session that adds
   * the field will see this go red, which is exactly the moment the enforcement has to arrive
   * with it.
   */
  it('does not declare from_plan_card_id, so nothing can write a link to a plan', () => {
    expect(Object.hasOwn(TradePayloadSchema.shape, 'from_plan_card_id')).toBe(false)
    expect(
      TradePayloadSchema.safeParse({
        body: '',
        timeframe: null,
        from_plan_card_id: '0195b0d3-4a1e-7000-8000-000000000000',
      }).success,
    ).toBe(false)
  })
})
