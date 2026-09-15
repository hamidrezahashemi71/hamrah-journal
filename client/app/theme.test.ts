import { describe, expect, it } from 'vitest'

import { LANGUAGE_STORAGE_KEY } from './language.ts'
import { readTheme, resolveTheme, THEME_STORAGE_KEY, writeTheme } from './theme.ts'

/**
 * The theme preference (13b). Hand-written against expected values, in its own file so `language.test.ts`
 * and `language-write.test.ts` are untouched — the rule this project has used since 12b-3.
 *
 * Pure: no DOM anywhere below. `applyTheme` and `prefersLight` are the two functions that touch one, and
 * they are the two this cannot see; `theme.spec.ts` drives them in a browser instead.
 */

const reading = (value: string | null) => () => ({ getItem: () => value })

describe('the stored theme', () => {
  it('reads a theme he chose', () => {
    expect(readTheme(reading('light'))).toBe('light')
    expect(readTheme(reading('dark'))).toBe('dark')
  })

  /**
   * **Nothing stored is not "dark"** — it is "follow the operating system", which is what the spec asks
   * for by default. Collapsing the two here would make the default unreachable, and a `light` that could
   * never come back on its own.
   */
  it('says nothing is stored, rather than guessing, when nothing is', () => {
    expect(readTheme(reading(null))).toBeNull()
  })

  it('treats a value it does not recognise as nothing stored', () => {
    expect(readTheme(reading('sepia'))).toBeNull()
    expect(readTheme(reading(''))).toBeNull()
  })

  /** Touching `window.localStorage` itself throws in a private window, so the throw has to land inside the try. */
  it('follows the system rather than failing when storage cannot be touched at all', () => {
    expect(
      readTheme(() => {
        throw new Error('blocked')
      }),
    ).toBeNull()
  })
})

describe('writing the theme', () => {
  it('writes the key it owns, and only that one', () => {
    const written: { key: string; value: string }[] = []
    expect(writeTheme(() => ({ setItem: (key, value) => written.push({ key, value }) }), 'light')).toBe(true)
    expect(written).toEqual([{ key: THEME_STORAGE_KEY, value: 'light' }])
    expect(THEME_STORAGE_KEY).not.toBe(LANGUAGE_STORAGE_KEY)
  })

  /** A refused write must be reported, so the toggle can leave the screen alone instead of lying about it. */
  it('reports a write the browser refused', () => {
    expect(
      writeTheme(() => ({
        setItem: () => {
          throw new Error('quota')
        },
      }), 'dark'),
    ).toBe(false)
  })
})

describe('which theme is actually in force', () => {
  it('uses his choice whichever way the system leans', () => {
    expect(resolveTheme('dark', true)).toBe('dark')
    expect(resolveTheme('light', false)).toBe('light')
  })

  it('follows the system when he has not chosen', () => {
    expect(resolveTheme(null, true)).toBe('light')
    expect(resolveTheme(null, false)).toBe('dark')
  })
})
