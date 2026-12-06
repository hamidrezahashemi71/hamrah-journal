import { describe, expect, it } from 'vitest'

import { CLOCK_FACE_STORAGE_KEY, otherFace, readClockFace, writeClockFace } from './faceChoice.ts'

/**
 * **The clock's face, remembered by this browser** (CLOCK-1 C2, D-1167) — the `sidebarShown` shape: the analogue face is
 * the default and the doubtful case; a refused write says so. Red-proof: the default turned to `'led'`.
 */
const holding = (value: string | null) => () => ({ getItem: (key: string) => (key === CLOCK_FACE_STORAGE_KEY ? value : null) })
const throwing = () => () => ({
  getItem: (): string | null => { throw new Error('storage refused') },
  setItem: (): void => { throw new Error('storage refused') },
})

describe('the clock face', () => {
  it('is the analogue face by default — nothing stored', () => {
    expect(readClockFace(holding(null))).toBe('analogue')
  })

  it('keeps «led» once chosen', () => {
    expect(readClockFace(holding('led'))).toBe('led')
  })

  it.each(['LED', 'digital', '', 'analog', 'true'])('reads any other word — %j — as the analogue face', (value) => {
    expect(readClockFace(holding(value))).toBe('analogue')
  })

  it('reads storage that throws as the analogue face, and a refused write returns false', () => {
    expect(readClockFace(throwing())).toBe('analogue')
    expect(writeClockFace(throwing(), 'led')).toBe(false)
  })

  it('writes its own two words, and a press turns to the other face', () => {
    const kept = new Map<string, string>()
    const storage = () => ({ setItem: (key: string, value: string) => { kept.set(key, value) } })
    expect(writeClockFace(storage, 'led')).toBe(true)
    expect(kept.get(CLOCK_FACE_STORAGE_KEY)).toBe('led')
    expect(otherFace('analogue')).toBe('led')
    expect(otherFace('led')).toBe('analogue')
  })
})
