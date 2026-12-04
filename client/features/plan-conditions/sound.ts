import { useEffect, useRef } from 'react'

import type { PlanConditionEvent } from '../../../shared/schemas/plan-condition.ts'
import type { ReadableStorage, WritableStorage } from '../../app/language.ts'
import { isVoiceTest, TEST_SOFTLY } from '../../app/voiceTest.ts'
import { firedSince } from './lines.ts'

/**
 * **«صدای شرط‌های پلن»** (SIG-A engine, D-860; the owner's "optional sound (Settings, default off)") — Settings →
 * «هشدارها». A preference of this browser, as the quote interval and the local clock are (D-578, D-763): in no journal
 * and no backup. **Off by default**, and storage that throws reads as off and writes as nothing.
 *
 * The sound is one short, soft tone made by the browser itself — no file to ship, nothing over the screen (S5).
 */
export const CONDITION_SOUND_STORAGE_KEY = 'hamrah.conditionSound'

export type ConditionSound = 'on' | 'off'

const local = (): Storage => window.localStorage

export function readConditionSound(storage: () => ReadableStorage = local): ConditionSound {
  try {
    return storage().getItem(CONDITION_SOUND_STORAGE_KEY) === 'on' ? 'on' : 'off'
  } catch {
    return 'off'
  }
}

/** False when the browser refused it — the choice holds for this page, it just will not be remembered. */
export function writeConditionSound(choice: ConditionSound, storage: () => WritableStorage = local): boolean {
  try {
    storage().setItem(CONDITION_SOUND_STORAGE_KEY, choice)
    return true
  } catch {
    return false
  }
}

/** The tone's loudness when a rule fires — a voice's test plays it at `TEST_SOFTLY` of this (item 6, D-1137). */
export const CONDITION_TONE_PEAK = 0.08

/** A quarter-second tone, fading out. A browser that will not play (no audio, a policy) plays nothing, silently. */
export function playConditionTone(peak: number = CONDITION_TONE_PEAK): void {
  try {
    const context = new AudioContext()
    const tone = context.createOscillator()
    const gain = context.createGain()
    tone.frequency.value = 660
    gain.gain.setValueAtTime(peak, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.25)
    tone.connect(gain).connect(context.destination)
    tone.start()
    tone.stop(context.currentTime + 0.25)
    tone.onended = () => { void context.close() }
  } catch {
    // No sound is the quiet failure of an optional sound.
  }
}

/**
 * **His speaker pressed** (DESK-NOTIFY-1B, D-1137): the choice flipped — kept by the category's «ذخیره» — and, when the press
 * turns it ON, the tone once, softly, as the test (his ruling, item 6). It plays in the simulator too: the tone is this page's.
 */
export function pressedConditionSound(choice: ConditionSound, test: () => void = () => { playConditionTone(CONDITION_TONE_PEAK * TEST_SOFTLY) }): ConditionSound {
  const next: ConditionSound = choice === 'on' ? 'off' : 'on'
  if (isVoiceTest(choice === 'on', next === 'on')) test()
  return next
}

/**
 * Plays the tone once when a rule fires while the day is open — never for what was there when it opened (`firedSince`),
 * and never when he has left it off. `day` starts the count again: another day's rules are not news.
 */
export function useConditionSound(events: readonly PlanConditionEvent[] | undefined, day: string | null, play: () => void = playConditionTone): void {
  const seen = useRef<{ readonly day: string | null; readonly ids: ReadonlySet<string> } | null>(null)
  useEffect(() => {
    if (events === undefined) return
    const before = seen.current?.day === day ? seen.current.ids : null
    seen.current = { day, ids: new Set(events.map((event) => event.id)) }
    if (firedSince(before, events).length > 0 && readConditionSound() === 'on') play()
  }, [events, day, play])
}
