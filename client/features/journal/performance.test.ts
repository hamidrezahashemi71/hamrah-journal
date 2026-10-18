import { describe, expect, it } from 'vitest'

import { currencySymbol } from '../../design/Money.tsx'
import { changeTone, signedPercent } from './performance.ts'

describe('signedPercent', () => {
  it.each([
    [530, '+5.30%'],
    [-120, '−1.20%'],
    [0, '0.00%'],
    [5, '+0.05%'],
    [-10_000, '−100.00%'],
  ])('%i bp reads %s, the sign in front', (bp, text) => {
    expect(signedPercent(bp)).toBe(text)
  })
})

describe('changeTone', () => {
  it('is green above zero, red below, plain at zero', () => {
    expect([changeTone(1), changeTone(-1), changeTone(0)]).toEqual(['profit', 'loss', 'plain'])
  })
})

describe('currencySymbol', () => {
  it('names the symbol of a currency that has one, and none for a code it does not know', () => {
    expect(currencySymbol('USD')).toBe('$')
    expect(currencySymbol('EUR')).toBe('€')
    expect(currencySymbol('ریال')).toBeNull()
  })
})
