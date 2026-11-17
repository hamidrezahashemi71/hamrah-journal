import { describe, expect, it } from 'vitest'

import { CARD_ORDER_STORAGE_KEY, readCardOrder, writeCardOrder } from './cardOrder.ts'

/**
 * **The day's order, remembered by this browser** (UX-10A item 2, D-1015): newest first unless he turned it; storage that
 * throws reads as newest and writes as nothing. Red-proof, against this file alone: the default read as 'oldest' — the
 * fresh-browser case red.
 */
const store = (value: string | null) => ({ getItem: (key: string) => (key === CARD_ORDER_STORAGE_KEY ? value : null) })
const refused = () => { throw new Error('blocked') }

describe('the day’s order', () => {
  it('is newest first on a fresh browser, and whatever is not "oldest" reads as newest', () => {
    expect(readCardOrder(() => store(null))).toBe('newest')
    expect(readCardOrder(() => store('newest'))).toBe('newest')
    expect(readCardOrder(() => store('sideways'))).toBe('newest')
    expect(readCardOrder(() => store('oldest'))).toBe('oldest')
  })

  it('a storage that throws reads as newest and writes as nothing', () => {
    expect(readCardOrder(refused)).toBe('newest')
    expect(writeCardOrder(refused, 'oldest')).toBe(false)
  })

  it('writes the order under its key', () => {
    const kept = new Map<string, string>()
    expect(writeCardOrder(() => ({ setItem: (key: string, value: string) => { kept.set(key, value) } }), 'oldest')).toBe(true)
    expect(kept.get(CARD_ORDER_STORAGE_KEY)).toBe('oldest')
  })
})
