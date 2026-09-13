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
   * **The link to a plan is declared — since 11c′, and not before.**
   *
   * Until then this test asserted the opposite, on purpose: while the field was undeclared, D-015's
   * rule forced the column NULL on every row and D-091's rule (a trade links only to a PLAN, in the
   * same account) was unreachable. It went red the moment the field was added, which was the moment
   * the enforcement in `link.ts` had to arrive with it. It did; see `link.test.ts` and the repository.
   */
  it('declares from_plan_card_id — a trade may say which plan it was recorded from', () => {
    expect(Object.hasOwn(TradePayloadSchema.shape, 'from_plan_card_id')).toBe(true)
    expect(
      TradePayloadSchema.safeParse({
        body: '',
        timeframe: null,
        from_plan_card_id: '0195b0d3-4a1e-7000-8000-000000000000',
      }).success,
    ).toBe(true)
  })

  it('treats a missing link as none — most trades were never planned in the app', () => {
    const parsed = TradePayloadSchema.parse({ body: '', timeframe: null })
    expect(parsed.from_plan_card_id).toBeNull()
  })

  it('refuses a link that is not a card id', () => {
    expect(
      TradePayloadSchema.safeParse({ body: '', timeframe: null, from_plan_card_id: 'plan-1' }).success,
    ).toBe(false)
  })
})
