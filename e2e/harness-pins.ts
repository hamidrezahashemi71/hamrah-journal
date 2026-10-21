import { MOOD_ASK_PIN_KEY } from '../client/features/day-mood/moodAsked.ts'
import { VEIL_PIN_KEY } from '../client/features/day-rules/veil.ts'

/**
 * **GREEN-2's two pins, for every storage state the suite sets** (D-667, D-669) — the default in `playwright.config.ts`
 * and each spec's own (a spec that runs in Farsi replaces the whole state, so it carries them too). The mood picker does
 * not open by itself on a spec's today, and a prop account's balance and today's nets are not veiled. No screen of the
 * app writes either; `day-rules.spec.ts` runs without both, since they are its subject.
 */
export const HARNESS_PINS = [
  { name: MOOD_ASK_PIN_KEY, value: 'never' },
  { name: VEIL_PIN_KEY, value: 'off' },
] as const
