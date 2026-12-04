import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// The window's sounds are `shared/sound/chime.ts`'s bytes (D-1095), moved there by DESK-NOTIFY-1B item 6 (D-1137); this half writes their files.
import { chimeWav, endWav } from '../../shared/sound/chime.ts'

/** The journal's own sounds a notice may ask for: a plan's fill (D-1095), an order's end without one (ORDER-END-1, D-1138). */
export type DeskSound = 'fill' | 'end'

/** Each sound's fixed file name in the OS temp folder — one journal on his machine has the window. */
export const SOUND_FILES: Readonly<Record<DeskSound, string>> = { fill: 'hamrah-journal-chime.wav', end: 'hamrah-journal-end.wav' }
const SOUND_BYTES: Readonly<Record<DeskSound, () => Uint8Array>> = { fill: chimeWav, end: endWav }

const sameBytes = (path: string, bytes: Uint8Array): boolean => {
  try {
    return Buffer.from(readFileSync(path)).equals(Buffer.from(bytes))
  } catch {
    return false
  }
}

/**
 * **Each sound's file, written once a process** (the plan's §2.4): its bytes into `folder` under its fixed name — written
 * beside, then renamed, so a window never reads half a file; left as it is when it already holds those bytes. Answers its path,
 * or null when it cannot be written — said once for that sound, and the window is still drawn, silent. Never retried.
 */
export function soundFilesIn(folder: string, report: (cause: unknown) => void): (sound: DeskSound) => string | null {
  const made = new Map<DeskSound, string | null>()
  return (sound) => {
    const known = made.get(sound)
    if (known !== undefined) return known
    const path = join(folder, SOUND_FILES[sound])
    const bytes = SOUND_BYTES[sound]()
    try {
      if (!sameBytes(path, bytes)) {
        const beside = `${path}.${String(process.pid)}.tmp`
        writeFileSync(beside, bytes)
        renameSync(beside, path)
      }
      made.set(sound, path)
    } catch (cause: unknown) {
      report(new Error(`[desk] the ${sound} sound could not be written to the temp folder — the window is drawn silent`, { cause }))
      made.set(sound, null)
    }
    return made.get(sound) ?? null
  }
}
