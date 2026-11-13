import { describe, expect, it } from 'vitest'

import { orderTypeText } from './orderType.ts'

describe('«سفارش: Stop» on a #trade (GREEN-4, D-983)', () => {
  it('says MetaTrader’s own word, Latin in both languages', () => {
    expect(orderTypeText({ order_type: 'STOP' }, 'fa')).toBe('Stop')
    expect(orderTypeText({ order_type: 'MARKET' }, 'en')).toBe('Market')
    expect(orderTypeText({ order_type: 'LIMIT' }, 'fa')).toBe('Limit')
  })

  it('says nothing when the order type was not read', () => {
    expect(orderTypeText({ order_type: null }, 'fa')).toBeNull()
  })
})
