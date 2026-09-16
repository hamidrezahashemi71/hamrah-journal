import { describe, expect, it } from 'vitest'

import { readStartFolded, resolveStartFolded, START_FOLDED_STORAGE_KEY, writeStartFolded } from './foldPreference.ts'

/** "Cards start folded" (14c §5), in the shape of `theme.test.ts`. Pure: no DOM below. */

const reading = (value: string | null) => () => ({ getItem: () => value })

describe('the stored preference', () => {
  it('reads what he chose', () => {
    expect(readStartFolded(reading('true'))).toBe(true)
    expect(readStartFolded(reading('false'))).toBe(false)
  })

  it('says nothing is stored when nothing is', () => {
    expect(readStartFolded(reading(null))).toBeNull()
  })

  it('treats a value it does not recognise as nothing stored', () => {
    for (const value of ['', '1', 'yes', 'TRUE', 'collapsed']) expect(readStartFolded(reading(value))).toBeNull()
  })

  it('reads nothing, rather than failing, when storage cannot be touched at all', () => {
    const blocked = (): never => {
      throw new Error('blocked')
    }
    expect(readStartFolded(blocked)).toBeNull()
    expect(readStartFolded(() => ({ getItem: blocked }))).toBeNull()
  })
})

describe('storing it', () => {
  it('writes its own key, as the string the reader accepts', () => {
    const written = new Map<string, string>()
    const storage = () => ({
      setItem: (key: string, value: string) => {
        written.set(key, value)
      },
    })

    expect(writeStartFolded(storage, true)).toBe(true)
    expect([...written]).toEqual([[START_FOLDED_STORAGE_KEY, 'true']])
    expect(readStartFolded(() => ({ getItem: (key: string) => written.get(key) ?? null }))).toBe(true)

    expect(writeStartFolded(storage, false)).toBe(true)
    expect(written.get(START_FOLDED_STORAGE_KEY)).toBe('false')
  })

  /** The refusal is the path that matters: the control must learn that the choice will not survive a reload. */
  it('says so when the browser refuses — a full quota, or no storage at all', () => {
    const full = (): never => {
      throw new DOMException('full', 'QuotaExceededError')
    }
    expect(writeStartFolded(() => ({ setItem: full }), true)).toBe(false)
    expect(
      writeStartFolded(() => {
        throw new Error('blocked')
      }, true),
    ).toBe(false)
  })

  it('is stored under the key the brief names', () => {
    expect(START_FOLDED_STORAGE_KEY).toBe('hamrah.cards.collapsed')
  })
})

describe('how the day opens', () => {
  it('unfolded unless he said otherwise — the suite reads cards because they are on screen', () => {
    expect(resolveStartFolded(null)).toBe(false)
  })

  it('as he chose, when he chose', () => {
    expect(resolveStartFolded(true)).toBe(true)
    expect(resolveStartFolded(false)).toBe(false)
  })
})
