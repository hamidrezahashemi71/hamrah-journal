import { describe, expect, it } from 'vitest'

import { PlacedTypeSchema } from './day-order.ts'
import { orderTicketOf, orderTypeOf, orderTypesOfRead } from './order-type.ts'

describe('how an opening order was placed, in the journal’s three words (GREEN-4, D-983)', () => {
  it('reads every one of MetaTrader’s nine types: market, stop and limit by name, the rest as unknown', () => {
    const words = Object.fromEntries(PlacedTypeSchema.options.map((placed) => [placed, orderTypeOf(placed)]))
    expect(words).toEqual({
      BUY: 'MARKET', SELL: 'MARKET', BUY_STOP: 'STOP', SELL_STOP: 'STOP', BUY_LIMIT: 'LIMIT', SELL_LIMIT: 'LIMIT',
      BUY_STOP_LIMIT: null, SELL_STOP_LIMIT: null, CLOSE_BY: null,
    })
  })

  it('is unknown, never MARKET, when the read did not return the order', () => {
    expect(orderTypeOf(undefined)).toBeNull()
    const typeOf = orderTypesOfRead([{ ticket: orderTicketOf(385_816_903), placed_type: 'SELL_STOP' }])
    expect(typeOf(385_816_903)).toBe('STOP')
    expect(typeOf(385_787_639)).toBeNull()
  })
})
