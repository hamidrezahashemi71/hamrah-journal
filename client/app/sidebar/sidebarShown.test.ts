import { describe, expect, it } from 'vitest'

import { LANGUAGE_STORAGE_KEY } from '../language.ts'
import { THEME_STORAGE_KEY } from '../theme.ts'
import { readSidebarShown, SIDEBAR_STORAGE_KEY, writeSidebarShown } from './sidebarShown.ts'

/** Whether the sidebar is shown (UX-3 item 5), remembered as the theme is. Pure: no DOM below. */
const reading = (value: string | null) => () => ({ getItem: () => value })

describe('the stored sidebar choice', () => {
  it('reads what he chose', () => {
    expect(readSidebarShown(reading('hidden'))).toBe(false)
    expect(readSidebarShown(reading('shown'))).toBe(true)
  })

  /** The sidebar holds the account switcher: with nothing stored, or nonsense, it is there. */
  it('is shown when nothing is stored, or something it does not recognise', () => {
    expect(readSidebarShown(reading(null))).toBe(true)
    expect(readSidebarShown(reading(''))).toBe(true)
    expect(readSidebarShown(reading('false'))).toBe(true)
  })

  it('is shown rather than failing when storage cannot be touched at all', () => {
    expect(
      readSidebarShown(() => {
        throw new Error('blocked')
      }),
    ).toBe(true)
  })
})

describe('writing the sidebar choice', () => {
  it('writes the key it owns, and only that one', () => {
    const written: { key: string; value: string }[] = []
    const storage = () => ({ setItem: (key: string, value: string) => written.push({ key, value }) })
    expect(writeSidebarShown(storage, false)).toBe(true)
    expect(writeSidebarShown(storage, true)).toBe(true)
    expect(written).toEqual([
      { key: SIDEBAR_STORAGE_KEY, value: 'hidden' },
      { key: SIDEBAR_STORAGE_KEY, value: 'shown' },
    ])
    expect([THEME_STORAGE_KEY, LANGUAGE_STORAGE_KEY]).not.toContain(SIDEBAR_STORAGE_KEY)
  })

  it('reports a write the browser refused', () => {
    expect(
      writeSidebarShown(() => ({
        setItem: () => {
          throw new Error('quota')
        },
      }), false),
    ).toBe(false)
  })
})
