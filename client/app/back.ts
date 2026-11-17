/**
 * **The addresses this tab moved through inside the app, since it loaded** (UX-10A item 5, D-1015) — in memory only
 * (scope-warden's cut): what the back icon reads to choose between `history.back()` and the journal. Pure, so the two
 * paths are tested without a browser; `useRoute.ts` feeds it every `hashchange`.
 *
 * - The same address again is no move (a leave guard putting the address back fires one).
 * - A replaced entry (`navigateReplacing`) takes the top's place — so the landing's own rewrite of `#/` never reads as a
 *   page to go back to, and back never leaves the app.
 * - The address one step down is a back; anything else a step forward. A forward to the same address as the one below
 *   reads as a back — the icon then goes to the journal rather than one page further: never out of the app, only less far.
 */
export const STEPS_KEPT = 50

export function stepsAfter(steps: readonly string[], hash: string, replaced: boolean): string[] {
  if (steps[steps.length - 1] === hash) return [...steps]
  if (replaced || steps.length === 0) return [...steps.slice(0, -1), hash]
  if (steps[steps.length - 2] === hash) return steps.slice(0, -1)
  return [...steps, hash].slice(-STEPS_KEPT)
}

/** Whether the back icon can step back inside the app, rather than go to the journal. */
export const canStepBack = (steps: readonly string[]): boolean => steps.length > 1
