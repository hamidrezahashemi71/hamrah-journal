import { describe, expect, it } from 'vitest'

import { DEFAULT_LANGUAGE, directionOf, LANGUAGE_STORAGE_KEY, readLanguage, type ReadableStorage } from './language.ts'

/** A storage holding exactly the entries given. */
const holding = (entries: Record<string, string>): (() => ReadableStorage) => () => ({
  getItem: (key) => entries[key] ?? null,
})

describe('readLanguage', () => {
  it('is Farsi when nothing is stored', () => {
    expect(DEFAULT_LANGUAGE).toBe('fa')
    expect(readLanguage(holding({}))).toBe('fa')
  })

  it('reads either language back', () => {
    expect(readLanguage(holding({ [LANGUAGE_STORAGE_KEY]: 'en' }))).toBe('en')
    expect(readLanguage(holding({ [LANGUAGE_STORAGE_KEY]: 'fa' }))).toBe('fa')
  })

  /** Stored values are untrusted input, like a draft (`validation.ts`): anything else is the default. */
  it.each(['EN', 'english', 'fa-IR', '', 'null'])('treats %j as unset', (stored) => {
    expect(readLanguage(holding({ [LANGUAGE_STORAGE_KEY]: stored }))).toBe('fa')
  })

  it('is not confused by a similar key', () => {
    expect(readLanguage(holding({ language: 'en', 'hamrah.lang': 'en' }))).toBe('fa')
  })

  /** A private window throws on `window.localStorage` itself — the app still starts. */
  it('falls back when reaching the storage throws', () => {
    expect(readLanguage(() => { throw new Error('SecurityError') })).toBe('fa')
  })

  it('falls back when reading from it throws', () => {
    expect(readLanguage(() => ({ getItem: () => { throw new Error('blocked') } }))).toBe('fa')
  })
})

describe('directionOf', () => {
  it('is right-to-left for Farsi and left-to-right for English', () => {
    expect(directionOf('fa')).toBe('rtl')
    expect(directionOf('en')).toBe('ltr')
  })
})
