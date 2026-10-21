import { describe, expect, it } from 'vitest'

import { BALANCE_STORAGE_KEY } from '../journal/balanceShown.ts'
import { countReveal, readReveals, REVEALS_STORAGE_KEY } from './reveals.ts'

/**
 * **The day's looks at the hidden balance** (G8, D-667), counted per account and broker day in this browser. Pure: a
 * map stands in for `localStorage`. Red-proofs, each against this file alone: a count kept per account alone (two
 * days summed); a broken record read as an error — each turned a case below red.
 */
function memory(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value) }, items }
}

describe('the reveal count', () => {
  it('is none until he looks, then one more per look, per account and per day', () => {
    const store = memory()
    expect(readReveals(() => store, 'a', '2026-10-21')).toBeNull()
    expect(countReveal(() => store, 'a', '2026-10-21')).toBe(true)
    countReveal(() => store, 'a', '2026-10-21')
    countReveal(() => store, 'a', '2026-10-22')
    countReveal(() => store, 'b', '2026-10-21')
    expect(readReveals(() => store, 'a', '2026-10-21')).toBe(2)
    expect(readReveals(() => store, 'a', '2026-10-22')).toBe(1)
    expect(readReveals(() => store, 'b', '2026-10-21')).toBe(1)
    expect([...store.items.keys()]).toEqual([REVEALS_STORAGE_KEY])
    expect(REVEALS_STORAGE_KEY).not.toBe(BALANCE_STORAGE_KEY)
  })

  it('keeps the latest sixty days and drops the oldest', () => {
    const store = memory()
    for (let day = 1; day <= 61; day += 1) countReveal(() => store, 'a', `2026-${day <= 31 ? '08' : '09'}-${String(day <= 31 ? day : day - 31).padStart(2, '0')}`)
    expect(readReveals(() => store, 'a', '2026-08-01')).toBeNull()
    expect(readReveals(() => store, 'a', '2026-08-02')).toBe(1)
    expect(readReveals(() => store, 'a', '2026-09-30')).toBe(1)
  })

  it('reads a broken record, or storage that throws, as no count — and a refused write as false', () => {
    expect(readReveals(() => memory({ [REVEALS_STORAGE_KEY]: 'not json' }), 'a', '2026-10-21')).toBeNull()
    expect(readReveals(() => memory({ [REVEALS_STORAGE_KEY]: '{"a:2026-10-21":"3"}' }), 'a', '2026-10-21')).toBeNull()
    expect(readReveals(() => { throw new Error('blocked') }, 'a', '2026-10-21')).toBeNull()
    const refusing = { getItem: () => null, setItem: () => { throw new Error('quota') } }
    expect(countReveal(() => refusing, 'a', '2026-10-21')).toBe(false)
  })
})
