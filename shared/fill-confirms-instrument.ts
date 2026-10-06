import { riskForVolumeMinor } from './risk.ts'
import type { InstrumentFill } from './schemas/instrument-fill.ts'
import type { Instrument } from './schemas/instrument.ts'

/**
 * **Whether a real fill proves the journal's multiplier** (day 20).
 *
 * Pure: no SQL, no `fs`, no clock (`CLAUDE.md` rule 8), the same shape as `shared/instrument-spec.ts`.
 *
 * ## Why this exists beside that file, instead of inside it
 *
 * `instrument-spec.ts` compares the journal's row against the broker **describing itself**, and on his
 * terminal the broker describes itself inconsistently: its tick pair derives 1000 where its contract
 * size derives 10000, so D-259 refuses it and goes on refusing it. Nothing here changes that; the
 * refusal is not a bug to be routed around.
 *
 * This file compares the row against the broker **having paid out**, which is a different kind of
 * evidence and the only kind that can settle a contradiction in the first kind. On ticket 385735537:
 *
 *     (4152.00 - 4146.74) x 0.01 lot x 10000 minor  =  526 minor  =  $5.26   <- what he was paid
 *     the same distance against the broker's tick value         =  $0.53
 *
 * ## What it refuses to do
 *
 * It does not choose, adjust or propose a figure. It answers one yes-or-no question — *does the money
 * this fill paid match what this row predicts?* — and shows both numbers either way, because the
 * arithmetic is the evidence and a bare verdict he cannot check is worth nothing.
 *
 * ## What one fill can and cannot prove, stated because the comparison looks exact and is not
 * (`data-integrity-reviewer`, day 20)
 *
 * The equality below is exact, but it is exact against a **rounded** prediction: `riskForVolumeMinor`
 * ends in `Math.round`. So a fill pins the multiplier to a window rather than to a point, and the window
 * is `price_scale × 100 ÷ (distance × volume)` wide in minor units.
 *
 * On his own fill — distance 526, volume 1, scale 100 — that is `10000 ÷ 526 ≈ 19` minor units, so
 * **any multiplier from about 9991 to 10009 would also have predicted $5.26.** This fill therefore proves
 * `10000` to about a tenth of a percent, and emphatically rules out the `1000` his broker's tick value
 * implies; it cannot tell 10000 from 10005, and nothing here claims it can.
 *
 * The window narrows in proportion to `distance × volume`, so a bigger fill is a stronger proof, and two
 * fills narrow it further by intersecting. Enumerated rather than reasoned about: his 2026-10-06 fill
 * admits `9991..10009`, migration 0002's larger one (471 × 2 lots, $9.42) admits `9995..10005`, and
 * together they admit only the second. That is a property of proving a multiplier from a payment, not a
 * looseness in this function — there is no tolerance to tighten, and adding one would widen the window
 * rather than narrow it.
 *
 * The figures are derived, never stored (D-003), so a wrong confirmation here does not mis-record a
 * new card: it would leave a false statement attached to the multiplier that every money figure in the
 * journal is computed from, where a later reader would believe it.
 */

/** Why the fill cannot vouch for the row. Each names the two numbers that disagree. */
export type FillRefusal =
  /**
   * Opened and closed at the same price, so there is nothing to multiply and every multiplier predicts
   * nothing.
   *
   * **What this guard actually buys, measured rather than assumed.** It does not change the verdict:
   * `profit_minor` cannot be zero (the schema and migration 0011 both refuse one), so a flat fill would
   * be refused anyway as a profit of 5.26 against a prediction of 0.00. What it buys is a refusal he can
   * act on — *you have given me one price twice* rather than arithmetic that looks like a broken
   * multiplier. Red-proofing it proved exactly that and no more, which is why this says so.
   *
   * It becomes load-bearing the day a zero profit is permitted anywhere, and that is the reason to keep
   * it rather than lean on a rule held in another file.
   */
  | { reason: 'no-price-distance'; priceScaled: number }
  /**
   * **The one that means something.** The fill's own money does not match what this row predicts, so
   * either the row is wrong or the fill was not what it was described as. Both figures are carried,
   * never just the verdict.
   */
  | { reason: 'profit-disagrees'; predictedMinor: number; reportedMinor: number }

/**
 * - `confirmable` — the fill's profit is exactly what the row predicts. The only verdict that permits
 *   a write, and it changes no figure: it records that a hand-seeded number has now been paid out.
 * - `refused` — one of the two above.
 *
 * There is no `differs` here, unlike the specification comparison. A specification can disagree in one
 * field and still be a coherent description; a fill either paid what the row says or it did not.
 */
export type FillVerdict = 'confirmable' | 'refused'

export interface FillComparison {
  readonly verdict: FillVerdict
  /** What the journal's `value_per_unit_minor` says this fill should have paid, as a magnitude. */
  readonly predictedMinor: number
  /** What the fill actually paid, as a magnitude — the sign is in the fill and not compared. */
  readonly reportedMinor: number
  /** Every refusal that applies, not just the first (`instrument-spec.ts`'s rule). */
  readonly refusals: readonly FillRefusal[]
}

/**
 * **Does this fill's money agree with this row's multiplier?**
 *
 * `riskForVolumeMinor` does the arithmetic — the same function that computes the money at risk on every
 * card, reused rather than restated. Feeding it the open as the entry and the close as the stop is not
 * a pun: it multiplies a *price distance* by a volume and a multiplier, and that is exactly what a
 * closed fill is. Writing the formula out a second time here would be a second place for it to be
 * wrong, and this one would be wrong in the direction of agreeing with itself.
 *
 * **Magnitudes, deliberately.** A BUY that gained 5.26 and a SELL that lost 5.26 prove the same thing
 * about what a price unit is worth, so the comparison takes the absolute value and the fill's direction
 * is never stored. The sign is kept in `profit_minor` for the reader, not for the arithmetic.
 */
export function fillComparisonFor(instrument: Instrument, fill: InstrumentFill): FillComparison {
  const distance = Math.abs(fill.close_price_scaled - fill.open_price_scaled)
  const reportedMinor = Math.abs(fill.profit_minor)

  if (distance === 0) {
    return {
      verdict: 'refused',
      predictedMinor: 0,
      reportedMinor,
      refusals: [{ reason: 'no-price-distance', priceScaled: fill.open_price_scaled }],
    }
  }

  const predictedMinor = riskForVolumeMinor({
    instrument,
    entryScaled: fill.open_price_scaled,
    stopScaled: fill.close_price_scaled,
    volumeLotsHundredths: fill.volume_lots_hundredths,
  })

  if (predictedMinor !== reportedMinor) {
    return {
      verdict: 'refused',
      predictedMinor,
      reportedMinor,
      refusals: [{ reason: 'profit-disagrees', predictedMinor, reportedMinor }],
    }
  }

  return { verdict: 'confirmable', predictedMinor, reportedMinor, refusals: [] }
}

/** The single place that decides a write is permitted. The route asks this, never the client. */
export function mayConfirmFromFill(comparison: FillComparison): boolean {
  return comparison.verdict === 'confirmable'
}

/**
 * **The six stored columns as the one fill they are**, or null when no fill has confirmed this row.
 *
 * The row stays flat because that is the shape of the table and of every other row in this codebase;
 * this is the one place that collapses it, so the domain and the screen read a fill rather than six
 * loose columns. The schema holds all-six-or-none in both directions, so the `null` returned here
 * means *no fill*, never *a fill with a piece missing* — but the fields are re-checked all the same,
 * because that invariant living elsewhere is exactly the kind of belief §7's banner is about.
 */
export function fillConfirmationOf(instrument: Instrument): InstrumentFill | null {
  const {
    fill_login,
    fill_ticket,
    fill_open_price_scaled,
    fill_close_price_scaled,
    fill_volume_lots_hundredths,
    fill_profit_minor,
  } = instrument

  if (
    fill_login === null ||
    fill_ticket === null ||
    fill_open_price_scaled === null ||
    fill_close_price_scaled === null ||
    fill_volume_lots_hundredths === null ||
    fill_profit_minor === null
  ) {
    return null
  }

  return {
    login: fill_login,
    ticket: fill_ticket,
    open_price_scaled: fill_open_price_scaled,
    close_price_scaled: fill_close_price_scaled,
    volume_lots_hundredths: fill_volume_lots_hundredths,
    profit_minor: fill_profit_minor,
  }
}
