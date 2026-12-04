import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// The window's chime is `shared/sound/chime.ts`'s bytes (D-1095), moved there by DESK-NOTIFY-1B item 6 (D-1137); this half writes its file.
import { chimeWav } from '../../shared/sound/chime.ts'

/** The fixed name of the chime's file in the OS temp folder — one journal on his machine has the window. */
export const CHIME_FILE = 'hamrah-journal-chime.wav'

const sameBytes = (path: string, bytes: Uint8Array): boolean => {
  try {
    return Buffer.from(readFileSync(path)).equals(Buffer.from(bytes))
  } catch {
    return false
  }
}

/**
 * **The chime's file, written once a process** (the plan's §2.4): `chimeWav()`'s bytes into `folder` under a fixed name —
 * written beside, then renamed, so a window never reads half a file; left as it is when it already holds those bytes.
 * Answers its path, or null when it cannot be written — said once, and the window is still drawn, silent. Never retried.
 */
export function chimeFileIn(folder: string, report: (cause: unknown) => void): () => string | null {
  let made: string | null | undefined
  return () => {
    if (made !== undefined) return made
    const path = join(folder, CHIME_FILE)
    const bytes = chimeWav()
    try {
      if (!sameBytes(path, bytes)) {
        const beside = `${path}.${String(process.pid)}.tmp`
        writeFileSync(beside, bytes)
        renameSync(beside, path)
      }
      made = path
    } catch (cause: unknown) {
      report(new Error('[desk] the chime could not be written to the temp folder — the window is drawn silent', { cause }))
      made = null
    }
    return made
  }
}
