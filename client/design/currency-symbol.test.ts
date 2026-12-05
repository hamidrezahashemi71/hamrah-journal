import { describe, expect, it } from 'vitest'

import { currencySymbol } from './Money.tsx'

/** The month header's tile shows `$105,303.17` (HEADER-1, D-558) — moved here, beside `Money`, from `journal/performance.test.ts` (D-1158). */
describe('currencySymbol', () => {
  it('names the symbol of a currency that has one, and none for a code it does not know', () => {
    expect(currencySymbol('USD')).toBe('$')
    expect(currencySymbol('EUR')).toBe('€')
    expect(currencySymbol('ریال')).toBeNull()
  })
})
