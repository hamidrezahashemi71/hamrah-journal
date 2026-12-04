import { chimeWav, endWav } from '../../shared/sound/chime.ts'

/**
 * **A voice's test** (DESK-NOTIFY-1B item 6, D-1137; his ruling: "turning a voice's speaker ON plays its sound once, softly, as
 * the test") — the voice's OWN sound, once, at half its loudness, when a press turns it on; never when it turns off. A voice
 * with no sound of the journal's plays nothing: the signal's and the tips' windows are silent, and an alert's voice is Windows'
 * toast and the phone's push, not a sound of the page.
 *
 * Played through Web Audio from the bytes themselves (no `blob:` URL for the page's CSP to refuse). A browser that will not play
 * — no audio device, a policy — plays nothing, silently: a test is never an error.
 */
export const TEST_SOFTLY = 0.5

/** Whether a press is a voice's test: it turned the voice ON. */
export const isVoiceTest = (wasOn: boolean, isOn: boolean): boolean => !wasOn && isOn

/** What the player needs of Web Audio — a test hands its own. */
export interface SoundOut {
  createGain(): GainNode
  createBufferSource(): AudioBufferSourceNode
  decodeAudioData(bytes: ArrayBuffer): Promise<AudioBuffer>
  readonly destination: AudioDestinationNode
  close(): Promise<void>
}

/** A WAV's bytes, once, at `TEST_SOFTLY`. */
export function playWavSoftly(bytes: Uint8Array, open: () => SoundOut = () => new AudioContext()): void {
  try {
    const out = open()
    const gain = out.createGain()
    gain.gain.value = TEST_SOFTLY
    gain.connect(out.destination)
    out.decodeAudioData(bytes.slice().buffer)
      .then((buffer) => {
        const source = out.createBufferSource()
        source.buffer = buffer
        source.connect(gain)
        source.onended = () => { void out.close() }
        source.start()
      })
      .catch(() => { void out.close() })
  } catch {
    // No sound is the quiet failure of a test.
  }
}

/** The fill's chime (§2.4) — the very bytes the desktop window plays. */
export const playChimeSoftly = (): void => { playWavSoftly(chimeWav()) }

/** An order's end (ORDER-END-1 part 2, D-1138) — its own sound, the very bytes its window plays. */
export const playEndSoftly = (): void => { playWavSoftly(endWav()) }
