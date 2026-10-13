import type { CardSeed } from '../cards/kinds/types.ts'
import type { RiskDerived, RiskDraft } from '../cards/risk/types.ts'

/**
 * **A calculation as the starting values of a `#plan`** (PLAN-1, owner's instruction 2026-10-13). Pure.
 *
 * "Create #plan from this calculation" opens the ordinary plan form with these in its boxes. Nothing is written by
 * the press: the form is a new card like any other, and the save is his.
 *
 * ## What is carried, and what is deliberately not
 *
 * The symbol, the side, the three prices and **the lots** — the six things he would otherwise retype, and the size is
 * the one he is about to type into MetaTrader.
 *
 * **Not the percentage, and not the risk amount.** The calculator's account size is a box he types in — a what-if is
 * the point of it — while a plan is measured against the journal's own derived balance, frozen on save (Part 3 §14).
 * A percentage carried across would be a percentage of a number the plan does not hold. So the seed carries the
 * volume alone, and the form works the percentage out from it against the real balance (`openingDraft`), exactly as a
 * trade recorded from a plan does (`record.ts`, D-113). When his typed account size IS the balance — the calculator
 * opens on it — the form shows the figures the calculator showed, because both are one function over the same inputs.
 * When it was a what-if, the form says what that size really risks on this account, which is the honest number.
 *
 * R:R and the break-even win rate are never stored (D-003): the form derives them from the same prices.
 *
 * ## When there is nothing to make a plan from
 *
 * `null` — and the button is disabled, saying what is missing — until there is a symbol, an entry, a stop on the
 * losing side of it, and a size. A plan made from half a calculation would be a plan he then has to finish by
 * hand, with nothing on screen to say which half the calculator supplied.
 */
export function planSeedOf({ symbol, draft, derived }: {
  /** The symbol picked in the calculator, or null while none is. */
  symbol: string | null
  draft: RiskDraft
  /** What the read-out shows; null while there is no instrument to price with. A refusal in it means no size. */
  derived: RiskDerived | null
}): CardSeed | null {
  const { entryScaled, stopScaled, targetScaled, volumeLotsHundredths } = draft
  if (symbol === null || entryScaled === null || stopScaled === null || volumeLotsHundredths === null) return null
  // No instrument to price with — or a refusal, which the read-out gives only while there is no size (`refusalFor`).
  if (derived === null || derived.refusal !== null) return null
  // The stop is on the losing side, by definition of a stop — the row's own rule (`assertStopOnLosingSide`), asked
  // here so the button never opens a form whose first save is a refusal.
  if (draft.direction === 'LONG' ? stopScaled >= entryScaled : stopScaled <= entryScaled) return null
  return {
    symbol,
    direction: draft.direction,
    entry_price_scaled: entryScaled,
    stop_price_scaled: stopScaled,
    target_price_scaled: targetScaled,
    volume_lots_hundredths: volumeLotsHundredths,
  }
}
