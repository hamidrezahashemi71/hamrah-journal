import type { z } from 'zod'

import type { Direction } from './primitives.ts'

/**
 * **The two cross-column rules of a card row, and neither of them names a kind.**
 *
 * Lifted out of `card.ts` on day 18, when `mt5_ticket` could not be added to a file already 57 lines
 * over the ~250 rule (D-141's ratchet, which refuses to let a grandfathered file grow). The seam is the
 * one the functions already described about themselves: `CardSchema` reads the *registry* to decide
 * which columns a kind may carry, while these two are relationships between columns that are true
 * **wherever those columns appear** — so a fifth kind carrying a position gets both at no cost.
 *
 * That is why they are written out rather than derived, and it is not the D-015 defect it resembles.
 * Each has a matching DDL CHECK — the guarantee — in migrations 0002 and 0003; these are the messages
 * that arrive first, and in words he can act on.
 *
 * Both are skipped while the columns they compare are null, so a half-filled card is never refused for
 * being half-filled (UX rule 4: he back-fills, and a form that will not save is a form he stops using).
 */

/**
 * **A scaled integer with no instrument to scale it is not a price.**
 *
 * `439412` is 4394.12 at XAUUSD's scale of 100 and 4.39412 at a five-decimal pair's 100000. With
 * `symbol` null there is nothing to resolve it against, so the number does not merely lack a label
 * — it has no value, and every figure derived from it is a guess. The volume is in the same group
 * because `lot_step`, `min_lot` and `value_per_unit_minor` all come from the instrument row too.
 *
 * `risk_pct_bp` and `balance_at_plan_minor` are deliberately not: basis points and minor units
 * describe themselves.
 *
 * Found by `data-integrity-reviewer`; the matching DDL CHECK is in migration 0003.
 */
export function assertPriceHasItsInstrument(
  row: {
    symbol: string | null
    entry_price_scaled: number | null
    stop_price_scaled: number | null
    target_price_scaled: number | null
    volume_lots_hundredths: number | null
    startup_stop_scaled: number | null
    startup_target_scaled: number | null
    close_stop_scaled: number | null
    close_target_scaled: number | null
  },
  ctx: z.RefinementCtx,
): void {
  if (row.symbol !== null) return

  const scaled = {
    entry_price_scaled: row.entry_price_scaled,
    stop_price_scaled: row.stop_price_scaled,
    target_price_scaled: row.target_price_scaled,
    volume_lots_hundredths: row.volume_lots_hundredths,
    // 0017's shown-only stops (23C-2): the same rule, held by the same CHECK clause (`data-integrity-reviewer`).
    startup_stop_scaled: row.startup_stop_scaled,
    startup_target_scaled: row.startup_target_scaled,
    close_stop_scaled: row.close_stop_scaled,
    close_target_scaled: row.close_target_scaled,
  }

  for (const [column, value] of Object.entries(scaled)) {
    if (value === null) continue
    ctx.addIssue({
      code: 'custom',
      path: [column],
      message: 'a price or volume needs the symbol that gives it a scale',
    })
  }
}

/** **A leg and its pyramid are named together** — `leg_index_goes_with_its_pyramid` (0021), as a sentence. */
export function assertLegHasItsPyramid(row: { pyramid_id: string | null; leg_index: number | null }, ctx: z.RefinementCtx): void {
  if ((row.pyramid_id === null) === (row.leg_index === null)) return
  ctx.addIssue({ code: 'custom', path: ['leg_index'], message: 'a leg number and its pyramid are set together, or neither' })
}

/** Below the entry for a long, above it for a short — the one comparison, asked by the row's rule below and by the fast plan's stop slide (D-1213). */
export function stopIsOnLosingSide(direction: Direction, entry: number, stop: number): boolean {
  return direction === 'LONG' ? stop < entry : stop > entry
}

/**
 * **The stop is on the losing side, by definition of a stop.**
 *
 * A long stopped out *above* its entry is not an unusual trade — it is two numbers the wrong way
 * round, and every figure derived from them is then confidently wrong: the lot size, the money at
 * risk, and the R:R, because `stopDistanceScaled` takes an absolute value and cannot tell. D-082
 * recorded that this is refused "loudly at the schema, where he can see it"; until migration 0002
 * there was no schema to refuse it in.
 *
 * Skipped while any of the three is null, so a half-filled card is not refused for being
 * half-filled.
 */
export function assertStopOnLosingSide(
  row: {
    direction: Direction | null
    entry_price_scaled: number | null
    stop_price_scaled: number | null
  },
  ctx: z.RefinementCtx,
): void {
  const { direction, entry_price_scaled: entry, stop_price_scaled: stop } = row
  if (direction === null || entry === null || stop === null) return

  if (stopIsOnLosingSide(direction, entry, stop)) return

  ctx.addIssue({
    code: 'custom',
    path: ['stop_price_scaled'],
    message: `a ${direction} stop must be ${direction === 'LONG' ? 'below' : 'above'} the entry`,
  })
}
