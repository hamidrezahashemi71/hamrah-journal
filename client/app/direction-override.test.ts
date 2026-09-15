import { describe, expect, it } from 'vitest'

import { DIRECTION_STORAGE_KEY, readDirection, type ReadableStorage } from './language.ts'

/**
 * The test-only direction override (D-153). Its own file, so `language.test.ts` — written on 12a and held
 * unmodified by the phase rule — is not reshaped to make room for it.
 */

const holding = (entries: Record<string, string>): (() => ReadableStorage) => () => ({
  getItem: (key) => entries[key] ?? null,
})

describe('readDirection', () => {
  it("follows the language when nothing overrides it — the only case a person's browser is ever in", () => {
    expect(readDirection(holding({}), 'fa')).toBe('rtl')
    expect(readDirection(holding({}), 'en')).toBe('ltr')
  })

  it('takes the override over the language, either way round', () => {
    expect(readDirection(holding({ [DIRECTION_STORAGE_KEY]: 'rtl' }), 'en')).toBe('rtl')
    expect(readDirection(holding({ [DIRECTION_STORAGE_KEY]: 'ltr' }), 'fa')).toBe('ltr')
  })

  it.each(['RTL', 'right', '', 'auto', 'null'])('ignores %j and follows the language', (stored) => {
    expect(readDirection(holding({ [DIRECTION_STORAGE_KEY]: stored }), 'en')).toBe('ltr')
  })

  it('is not confused by a similar key', () => {
    expect(readDirection(holding({ dir: 'rtl', 'hamrah.dir': 'rtl' }), 'en')).toBe('ltr')
  })

  it('follows the language when reaching or reading the storage throws', () => {
    expect(readDirection(() => { throw new Error('SecurityError') }, 'fa')).toBe('rtl')
    expect(readDirection(() => ({ getItem: () => { throw new Error('blocked') } }), 'en')).toBe('ltr')
  })
})
