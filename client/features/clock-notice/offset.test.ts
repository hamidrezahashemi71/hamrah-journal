import { describe, expect, it } from 'vitest'

import { formatOffset } from './offset.ts'

describe('formatOffset', () => {
  it('writes a broker offset as the broker does', () => {
    expect(formatOffset(180)).toBe('+03:00')
    expect(formatOffset(120)).toBe('+02:00')
    expect(formatOffset(0)).toBe('+00:00')
    expect(formatOffset(-270)).toBe('-04:30')
  })
})
