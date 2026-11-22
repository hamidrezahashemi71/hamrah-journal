import { describe, expect, it } from 'vitest'

import { EMPTY_FILTER } from './filter.ts'
import { CARD_FILTER_STORAGE_KEY, readCardFilter, writeCardFilter } from './storage.ts'

/**
 * **The day's filter, remembered per browser and per account** (FIELD-1D, D-598): a storage that throws reads as no
 * filter and writes as nothing — never as an error — and what one account's filter holds is not another's.
 */
function memory(): { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void; held: Map<string, string> } {
  const held = new Map<string, string>()
  return { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => { held.set(key, value) }, held }
}
const refusing = () => { throw new Error('SecurityError: storage is blocked') }

describe('the stored filter', () => {
  it('reads back what was written, for that account only', () => {
    const store = memory()
    const mine = { kinds: ['TRADE' as const], openPlans: true, tags: ['a'], untagged: true, starred: true }
    expect(writeCardFilter('acc-1', mine, () => store)).toBe(true)
    expect(writeCardFilter('acc-2', { ...EMPTY_FILTER, starred: true }, () => store)).toBe(true)
    expect(readCardFilter('acc-1', () => store)).toEqual(mine)
    expect(readCardFilter('acc-2', () => store)).toEqual({ ...EMPTY_FILTER, starred: true })
    expect(readCardFilter('acc-3', () => store)).toEqual(EMPTY_FILTER)
    expect([...store.held.keys()]).toEqual([CARD_FILTER_STORAGE_KEY])
  })

  it('reads no filter from storage that throws, or holds what is not a filter — and writes nothing to the first', () => {
    expect(readCardFilter('acc-1', refusing)).toEqual(EMPTY_FILTER)
    expect(writeCardFilter('acc-1', EMPTY_FILTER, refusing)).toBe(false)
    const store = memory()
    store.setItem(CARD_FILTER_STORAGE_KEY, '{not json')
    expect(readCardFilter('acc-1', () => store)).toEqual(EMPTY_FILTER)
    store.setItem(CARD_FILTER_STORAGE_KEY, JSON.stringify({ 'acc-1': { kinds: ['NOT_A_KIND'], tags: [], untagged: false, starred: false } }))
    expect(readCardFilter('acc-1', () => store)).toEqual(EMPTY_FILTER)
  })

  it('reads a filter stored before «پلن‌های فعال» as it was, with it off (UX-11 item 9)', () => {
    const store = memory()
    store.setItem(CARD_FILTER_STORAGE_KEY, JSON.stringify({ 'acc-1': { kinds: ['NOTE'], tags: ['a'], untagged: false, starred: true } }))
    expect(readCardFilter('acc-1', () => store)).toEqual({ kinds: ['NOTE'], openPlans: false, tags: ['a'], untagged: false, starred: true })
  })
})
