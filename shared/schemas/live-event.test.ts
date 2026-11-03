import { describe, expect, it } from 'vitest'

import { flatValue } from './live-event.ts'

/** **A column's value as it crosses the wire** (LIVE-1) — itself while flat, its JSON text only if deeper (none is). */
describe('flatValue', () => {
  it('keeps a scalar, a list of words and a flat object as they are', () => {
    expect(flatValue(50)).toBe(50)
    expect(flatValue(null)).toBeNull()
    expect(flatValue(['FOMO', 'EARLY_EXIT'])).toEqual(['FOMO', 'EARLY_EXIT'])
    expect(flatValue({ 'Level marked': 'YES' })).toEqual({ 'Level marked': 'YES' })
  })

  it('writes anything deeper as its JSON text, never dropping it', () => {
    expect(flatValue([{ a: 1 }])).toBe('[{"a":1}]')
    expect(flatValue({ a: [1] })).toBe('{"a":[1]}')
  })
})
