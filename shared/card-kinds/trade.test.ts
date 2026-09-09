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
})
