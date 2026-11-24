import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * **The journal's own chime** (DESK-NOTIFY-1 part B, D-1095; the owner's note #N-86QQX item 16: "when a plan fills … a
 * sound plays") — made here, in code anyone can read, never a recorded file (C18: nothing third-party in the build; the
 * plan's scope-warden cut 4: one source of truth, no committed WAV, no generator script).
 *
 * Two soft notes a fifth apart, C5 then G5, 180 ms each: a 10 ms rise, then an exponential fall that reaches silence
 * exactly at the note's end (no click), peak −14 dBFS — calm, under the level of a Windows notification. 22 050 Hz, mono,
 * 16-bit PCM: what `System.Media.SoundPlayer` plays from the window's own process (`tip-window.ps1`), ≈ 16 KB.
 */
export const CHIME_RATE = 22_050
const NOTES_HZ = [523.25, 783.99] as const
const NOTE_SECONDS = 0.18
const RISE_SECONDS = 0.01
/** −14 dBFS of a 16-bit sample's 32 767. */
const PEAK = Math.round(32_767 * 10 ** (-14 / 20))
/** How steep the fall is: e^−6 is about −52 dB before the fall is pulled to exact silence. */
const FALL = 6

const HEADER_BYTES = 44

/** One sample's loudness, 0…1, at `t` seconds into a note. */
function envelope(t: number): number {
  if (t < RISE_SECONDS) return t / RISE_SECONDS
  const x = (t - RISE_SECONDS) / (NOTE_SECONDS - RISE_SECONDS)
  return (Math.exp(-FALL * x) - Math.exp(-FALL)) / (1 - Math.exp(-FALL))
}

/** The whole sound as a RIFF/WAVE file's bytes. Pure: the same bytes every call. */
export function chimeWav(): Uint8Array {
  const perNote = Math.round(CHIME_RATE * NOTE_SECONDS)
  const samples = perNote * NOTES_HZ.length
  const bytes = new Uint8Array(HEADER_BYTES + samples * 2)
  const view = new DataView(bytes.buffer)
  const text = (at: number, word: string): void => { for (let i = 0; i < word.length; i += 1) view.setUint8(at + i, word.charCodeAt(i)) }
  text(0, 'RIFF')
  view.setUint32(4, bytes.length - 8, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true) // the format chunk's size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, CHIME_RATE, true)
  view.setUint32(28, CHIME_RATE * 2, true) // bytes a second
  view.setUint16(32, 2, true) // bytes a sample
  view.setUint16(34, 16, true) // bits a sample
  text(36, 'data')
  view.setUint32(40, samples * 2, true)
  NOTES_HZ.forEach((hz, note) => {
    for (let i = 0; i < perNote; i += 1) {
      const t = i / CHIME_RATE
      view.setInt16(HEADER_BYTES + (note * perNote + i) * 2, Math.round(PEAK * envelope(t) * Math.sin(2 * Math.PI * hz * t)), true)
    }
  })
  return bytes
}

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
