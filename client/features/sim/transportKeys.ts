import { dayStepOf, isBareKey, isTypingIn, type FocusedElement, type KeyChord } from '../cards/keymap.ts'

/**
 * **The transport bar's keys** (SIM-3 item 4, D-756): Space plays or pauses, the forward arrow plays one bar, and with
 * Shift the next day. Pure, as the journal's own keymap is (`keymap.ts`), whose predicates it reuses — so a key going
 * into a text field is the field's here exactly as it is there.
 *
 * "Forward" is the way the day tabs run: → in English, ← in Farsi (`dayStepOf`). The other arrow is not the bar's —
 * the played clock never goes back (D-745) — and stays the journal's: one day back, as on his own journal.
 */
export type TransportKey = 'toggle' | 'step' | 'next_day'

/** Elements Space presses: a key held there is theirs, not the bar's. */
const PRESSED_BY_SPACE = new Set(['BUTTON', 'A', 'SUMMARY'])

export function transportKeyOf(chord: KeyChord, direction: 'ltr' | 'rtl', focused: FocusedElement | null | undefined): TransportKey | null {
  if (!isBareKey(chord) || isTypingIn(focused)) return null
  if (chord.key === ' ') return focused !== null && focused !== undefined && PRESSED_BY_SPACE.has(focused.tagName.toUpperCase()) ? null : 'toggle'
  if (dayStepOf(chord.key, direction) !== 1) return null
  return chord.shiftKey ? 'next_day' : 'step'
}
