import type { ReadableStorage, WritableStorage } from '../../app/language.ts'

/**
 * **Which face the day's clock wears** (CLOCK-1 C2, D-1167; his ruling of 2026-11-23 15:40: the press on the clock is the
 * switch, remembered) — a preference of this browser, as the theme and the sidebar are (D-145): no row, no migration, in
 * no backup. Two words, so what is stored says what it means. **Anything else is the analogue face** — the emblem and the
 * default (his reference picture, 15:47); storage that throws reads as it too, and a refused write still switches the
 * face for this page.
 */
export const CLOCK_FACE_STORAGE_KEY = 'hamrah.clockFace'

export type ClockFace = 'analogue' | 'led'

export function readClockFace(storage: () => ReadableStorage): ClockFace {
  try {
    return storage().getItem(CLOCK_FACE_STORAGE_KEY) === 'led' ? 'led' : 'analogue'
  } catch {
    return 'analogue'
  }
}

/** `false` when the browser refused the write: the face still turns, and is simply the default on the next load. */
export function writeClockFace(storage: () => WritableStorage, face: ClockFace): boolean {
  try {
    storage().setItem(CLOCK_FACE_STORAGE_KEY, face)
    return true
  } catch {
    return false
  }
}

/** The face a press turns to. */
export function otherFace(face: ClockFace): ClockFace {
  return face === 'led' ? 'analogue' : 'led'
}
