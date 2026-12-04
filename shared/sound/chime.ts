/**
 * **The journal's own chime** (DESK-NOTIFY-1 part B, D-1095; the owner's note #N-86QQX item 16: "when a plan fills … a
 * sound plays") — made here, in code anyone can read, never a recorded file (C18: nothing third-party in the build; the
 * plan's scope-warden cut 4: one source of truth, no committed WAV, no generator script).
 *
 * Two soft notes a fifth apart, C5 then G5, 180 ms each: a 10 ms rise, then an exponential fall that reaches silence
 * exactly at the note's end (no click), peak −14 dBFS — calm, under the level of a Windows notification. 22 050 Hz, mono,
 * 16-bit PCM: what `System.Media.SoundPlayer` plays from the window's own process (`tip-window.ps1`), ≈ 16 KB.
 *
 * Moved here from `server/tips/chime.ts` by DESK-NOTIFY-1B (item 6, D-1137) — the same bytes, pinned by their hash in
 * `server/tips/chime.test.ts` — so the page plays the very sound as a voice's test (`client/app/voiceTest.ts`). Pure: no
 * file, no node module; the window's file is still written by `server/tips/chime.ts`.
 */
export const CHIME_RATE = 22_050
const RISE_SECONDS = 0.01
/** How steep the fall is: e^−6 is about −52 dB before the fall is pulled to exact silence. */
const FALL = 6

const HEADER_BYTES = 44

/** A sound of soft notes one after another: their pitches, each note's length, the peak in dBFS. */
interface Notes {
  readonly hz: readonly number[]
  readonly seconds: number
  readonly peakDb: number
}

/** The fill's chime: C5 then G5, a fifth up, 180 ms each, −14 dBFS (D-1095). */
const FILL: Notes = { hz: [523.25, 783.99], seconds: 0.18, peakDb: -14 }

/**
 * **An order's end** (ORDER-END-1 part 2, D-1138; his ruling: "its own soft sound, different from the fill's chime"): E5 then C5
 * — a major third DOWN where the fill's goes a fifth up — 200 ms each, −18 dBFS, a step under the fill's; the same envelope.
 */
const END: Notes = { hz: [659.25, 523.25], seconds: 0.2, peakDb: -18 }

/** One sample's loudness, 0…1, at `t` seconds into a note of `seconds`. */
function envelope(t: number, seconds: number): number {
  if (t < RISE_SECONDS) return t / RISE_SECONDS
  const x = (t - RISE_SECONDS) / (seconds - RISE_SECONDS)
  return (Math.exp(-FALL * x) - Math.exp(-FALL)) / (1 - Math.exp(-FALL))
}

/** The fill's chime as a RIFF/WAVE file's bytes. Pure: the same bytes every call. */
export const chimeWav = (): Uint8Array => notesWav(FILL)

/** An order's end, as a RIFF/WAVE file's bytes (D-1138). Pure. */
export const endWav = (): Uint8Array => notesWav(END)

function notesWav({ hz: notes, seconds, peakDb }: Notes): Uint8Array {
  const peak = Math.round(32_767 * 10 ** (peakDb / 20))
  const perNote = Math.round(CHIME_RATE * seconds)
  const samples = perNote * notes.length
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
  notes.forEach((hz, note) => {
    for (let i = 0; i < perNote; i += 1) {
      const t = i / CHIME_RATE
      view.setInt16(HEADER_BYTES + (note * perNote + i) * 2, Math.round(peak * envelope(t, seconds) * Math.sin(2 * Math.PI * hz * t)), true)
    }
  })
  return bytes
}
