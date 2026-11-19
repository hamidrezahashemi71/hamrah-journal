import { AFTER_RESULT_ASK_PIN_KEY } from '../client/features/after-result/setAside.ts'
import { CARD_ORDER_STORAGE_KEY } from '../client/features/cards/order/cardOrder.ts'
import { MOOD_ASK_PIN_KEY } from '../client/features/day-mood/moodAsked.ts'
import { VEIL_PIN_KEY } from '../client/features/day-rules/veil.ts'
import { SWEEP_ASK_PIN_KEY } from '../client/features/plan-sweep/sweepPin.ts'

/**
 * **GREEN-2's two pins and PLAN-SWEEP's one, for every storage state the suite sets** (D-667, D-669) — the default in `playwright.config.ts`
 * and each spec's own (a spec that runs in Farsi replaces the whole state, so it carries them too). The mood picker does
 * not open by itself on a spec's today, and a prop account's balance and today's nets are not veiled. No screen of the
 * app writes either; `day-rules.spec.ts` runs without both, since they are its subject.
 *
 * And the day's order (UX-10A item 2, D-1015): the suite's specs read a day top to bottom as it happened, so they keep
 * the oldest first — the one preference here a press of his does write. `card-order.spec.ts` takes it out on its own
 * page, since the newest-first default is its subject.
 *
 * And HOUG-1's dialog after a result (D-1024): it does not open by itself (the line under a result and the strip row
 * still open it on a press); `after-result.spec.ts` takes the pin out, since that is its subject.
 */
export const HARNESS_PINS = [
  { name: MOOD_ASK_PIN_KEY, value: 'never' },
  { name: VEIL_PIN_KEY, value: 'off' },
  { name: SWEEP_ASK_PIN_KEY, value: 'never' }, // PLAN-SWEEP: yesterday's plans do not ask by themselves (the chip shows)
  { name: CARD_ORDER_STORAGE_KEY, value: 'oldest' },
  { name: AFTER_RESULT_ASK_PIN_KEY, value: 'never' }, // HOUG-1: the dialog after a result does not open by itself
] as const
