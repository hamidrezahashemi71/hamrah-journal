import { describe, expect, it } from 'vitest'

import { COLUMNS_KEY, columnsKeyOf, readHidden, SIM_COLUMNS_KEY, writeHidden } from './columnsMemory.ts'

/**
 * **The columns he hid, remembered per window** (COL-HIDE-1, D-1205). Red-proofs, against this file alone: the journal's
 * choice read by the simulator's window; a storage read that throws reaching the page.
 */
function memory(): { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void; held: Map<string, string> } {
  const held = new Map<string, string>()
  return { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => { held.set(key, value) }, held }
}

describe('the columns he hid', () => {
  it('are kept per window: the simulator’s under its own key, never the journal’s', () => {
    const store = memory()
    writeHidden(columnsKeyOf(false), () => store, new Set(['side']))
    expect(readHidden(columnsKeyOf(false), () => store)).toEqual(new Set(['side']))
    expect(readHidden(columnsKeyOf(true), () => store)).toEqual(new Set())
    writeHidden(columnsKeyOf(true), () => store, new Set(['day', 'clock']))
    expect(readHidden(columnsKeyOf(true), () => store)).toEqual(new Set(['clock', 'day']))
    expect(readHidden(columnsKeyOf(false), () => store)).toEqual(new Set(['side']))
    expect([store.held.get(COLUMNS_KEY), store.held.get(SIM_COLUMNS_KEY)]).toEqual(['["side"]', '["clock","day"]'])
  })

  it('nothing stored, unreadable, unknown or all three: nothing hidden', () => {
    const store = memory()
    expect(readHidden(COLUMNS_KEY, () => store)).toEqual(new Set())
    for (const stored of ['side', '{"side":true}', '["feed","x"]', '["clock","day","side"]', 'null']) {
      store.held.set(COLUMNS_KEY, stored)
      expect(readHidden(COLUMNS_KEY, () => store), stored).toEqual(new Set())
    }
  })

  it('a storage that throws reads as nothing hidden and refuses a write quietly — the page still opens', () => {
    const refusing = { getItem: (): string | null => { throw new Error('SecurityError') }, setItem: (): void => { throw new Error('QuotaExceededError') } }
    expect(readHidden(COLUMNS_KEY, () => refusing)).toEqual(new Set())
    expect(() => { writeHidden(COLUMNS_KEY, () => refusing, new Set(['day'])) }).not.toThrow()
    expect(readHidden(COLUMNS_KEY, () => { throw new Error('no localStorage') })).toEqual(new Set())
  })
})
