import { describe, expect, it } from 'vitest'

import { LANGUAGE_STORAGE_KEY } from '../../app/language.ts'
import { THEME_STORAGE_KEY } from '../../app/theme.ts'
import { carryFramedPreferences } from './framedPreferences.ts'

/** SIM-3 (D-750): the framed simulator opens in his language and theme — those two values, nothing else. */
const memory = (): { items: Map<string, string>; storage: () => Storage } => {
  const items = new Map<string, string>()
  return { items, storage: () => ({ getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value) }) as Storage }
}

describe('carryFramedPreferences', () => {
  it('writes the language and the theme the frame was opened with', () => {
    const { items, storage } = memory()
    carryFramedPreferences('?lang=en&theme=light', storage)
    expect(items.get(LANGUAGE_STORAGE_KEY)).toBe('en')
    expect(items.get(THEME_STORAGE_KEY)).toBe('light')
  })

  it('carries «طلوع» as well — every theme of the list, not only the two the system knows (D-1021)', () => {
    const { items, storage } = memory()
    carryFramedPreferences('?theme=sunrise', storage)
    expect(items.get(THEME_STORAGE_KEY)).toBe('sunrise')
  })

  it('ignores a value that is not one of them, and an address that names neither', () => {
    const { items, storage } = memory()
    carryFramedPreferences('?lang=de&theme=neon&other=1', storage)
    carryFramedPreferences('', storage)
    expect(items.size).toBe(0)
  })
})
