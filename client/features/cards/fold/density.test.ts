import { describe, expect, it } from 'vitest'

import { DENSITY_STORAGE_KEY, readDensity, writeDensity } from './density.ts'

/**
 * «فشرده» is the one density remembered (UX-11 item 15, D-1064): a day opens compact after he chose it, folded
 * otherwise, and fold all / unfold all take the key away. Red-proof, this file alone: `writeDensity` storing `folded`
 * too (the second case red); `readDensity` answering `open` for anything not compact (the first red).
 */
function memory(): { items: Map<string, string>; storage: () => Storage } {
  const items = new Map<string, string>()
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value) },
    removeItem: (key: string) => { items.delete(key) },
  } as unknown as Storage
  return { items, storage: () => storage }
}

describe('the day’s density, remembered', () => {
  it('opens folded on a fresh browser, and compact only after compact was chosen', () => {
    const { storage } = memory()
    expect(readDensity(storage)).toBe('folded')
    expect(writeDensity(storage, 'compact')).toBe(true)
    expect(readDensity(storage)).toBe('compact')
  })

  it('remembers nothing else: fold all and unfold all take the key away', () => {
    for (const other of ['folded', 'open'] as const) {
      const { items, storage } = memory()
      writeDensity(storage, 'compact')
      writeDensity(storage, other)
      expect(items.has(DENSITY_STORAGE_KEY)).toBe(false)
      expect(readDensity(storage)).toBe('folded')
    }
  })

  it('reads a key it does not know as folded, and never a hamrah.cards key', () => {
    const { items, storage } = memory()
    items.set(DENSITY_STORAGE_KEY, 'open')
    expect(readDensity(storage)).toBe('folded')
    expect(DENSITY_STORAGE_KEY.startsWith('hamrah.cards')).toBe(false)
  })

  it('storage that throws reads as folded and says it could not write', () => {
    const throwing = (): Storage => { throw new Error('blocked') }
    expect(readDensity(throwing)).toBe('folded')
    expect(writeDensity(throwing, 'compact')).toBe(false)
  })
})
