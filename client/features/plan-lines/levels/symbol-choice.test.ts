import { describe, expect, it } from 'vitest'

import { readSymbolChoice, shownSymbolOf, symbolChoiceKey, writeSymbolChoice } from './symbolChoice.ts'

/**
 * **«سطوح» comes back to the symbol he last chose** (D-1234). Red-proofs, against this file alone after a green no-op: one
 * key for every account; a remembered symbol used though the account no longer offers it; a refused storage thrown on.
 */
const A = '7d1b2c3e-0000-4000-8000-000000000001'
const B = '7d1b2c3e-0000-4000-8000-000000000002'
const memory = () => {
  const kept = new Map<string, string>()
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value) } }
}
const OFFERED = [{ symbol: 'US500' }, { symbol: 'XAUUSD' }]

describe('the symbol of «سطوح»', () => {
  it('is remembered for its own account alone', () => {
    const storage = memory()
    writeSymbolChoice(A, 'XAUUSD', () => storage)
    expect([readSymbolChoice(A, () => storage), readSymbolChoice(B, () => storage)]).toEqual(['XAUUSD', null])
    expect(symbolChoiceKey(A)).not.toBe(symbolChoiceKey(B))
  })

  it('is the one chosen while the account offers it, else the first, as before any choice', () => {
    expect(shownSymbolOf(OFFERED, 'XAUUSD')?.symbol).toBe('XAUUSD')
    expect(shownSymbolOf(OFFERED, 'EURUSD')?.symbol).toBe('US500')
    expect(shownSymbolOf(OFFERED, null)?.symbol).toBe('US500')
    expect(shownSymbolOf([], 'XAUUSD')).toBeNull()
  })

  it('never fails where storage is refused', () => {
    const refused = (): never => { throw new Error('denied') }
    expect(readSymbolChoice(A, refused)).toBeNull()
    expect(() => { writeSymbolChoice(A, 'XAUUSD', refused) }).not.toThrow()
  })
})
