import type { AccountType } from '../../../../shared/schemas/primitives.ts'
import type { VoiceColumn, VoiceSettings } from '../../../../shared/schemas/voice-settings.ts'
import { isVoiceTest, playChimeSoftly, playEndSoftly } from '../../../app/voiceTest.ts'

/**
 * **What a voice's speaker plays when a press turns it on** (DESK-NOTIFY-1B item 6, D-1137) — the voice's own sound, softly, as
 * the test — the fill's chime, an order end's own sound (D-1138); null where the journal makes none: the signal's window is
 * silent, and **the simulator's journal has no desktop window
 * at all** (`tipWindowFor`), so a fill's chime would be a promise it never keeps there.
 */
const TESTS: Readonly<Record<VoiceColumn, (() => void) | null>> = { fill_sound: playChimeSoftly, order_end_sound: playEndSoftly, signal_notice: null }

export function voiceTestFor(voice: VoiceColumn, accountType: AccountType): (() => void) | null {
  if (accountType === 'SIM') return null
  return TESTS[voice]
}

/**
 * **One press of a voice's speaker, written first** — the test is played only once the journal has said the voice is ON, so a
 * write that did not arrive (an error toast, the face as it was) never sounds as if it had. Answers the voices as stored.
 */
export async function pressVoice(was: VoiceSettings, voice: VoiceColumn, write: (on: boolean) => Promise<VoiceSettings>, test: (() => void) | null): Promise<VoiceSettings> {
  const stored = await write(was[voice] !== 1)
  if (test !== null && isVoiceTest(was[voice] === 1, stored[voice] === 1)) test()
  return stored
}
