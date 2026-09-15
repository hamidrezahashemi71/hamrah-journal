import { describe, expect, it } from 'vitest'

import { DIRECTION_STORAGE_KEY, LANGUAGE_STORAGE_KEY, readLanguage, writeLanguage } from './language.ts'

/**
 * **The one control that changes the language writes what the next load reads** (12b-3). A new file, so
 * `language.test.ts` — the reading half — is untouched under the phase rule.
 */

function memoryStorage() {
  const entries = new Map<string, string>()
  return {
    entries,
    getItem: (key: string): string | null => entries.get(key) ?? null,
    setItem: (key: string, value: string): void => { entries.set(key, value) },
  }
}

describe('writeLanguage', () => {
  it('writes the key readLanguage reads, both ways', () => {
    const storage = memoryStorage()
    expect(writeLanguage(() => storage, 'en')).toBe(true)
    expect(readLanguage(() => storage)).toBe('en')
    expect(writeLanguage(() => storage, 'fa')).toBe(true)
    expect(readLanguage(() => storage)).toBe('fa')
  })

  it("writes only the app's own key — never the test harness's direction override (D-153)", () => {
    const storage = memoryStorage()
    writeLanguage(() => storage, 'en')
    expect([...storage.entries.keys()]).toEqual([LANGUAGE_STORAGE_KEY])
    expect(storage.entries.has(DIRECTION_STORAGE_KEY)).toBe(false)
  })

  it('reports a write the browser refused, rather than throwing', () => {
    expect(writeLanguage(() => { throw new Error('SecurityError') }, 'en')).toBe(false)
    expect(writeLanguage(() => ({ setItem: () => { throw new Error('QuotaExceededError') } }), 'en')).toBe(false)
  })
})
