/**
 * Position sizing, as pure integer arithmetic. `PHASE2_PLAN_CARD_SPEC.md` §5.
 *
 * **Why this exists at all, in one paragraph.** The request was "warn me if risk is over 1% of the
 * account". His own history says that alarm would have fired once in 27 trades — while his risk per
 * trade spanned 71×, from $1.93 to $137.42. A warning cannot fix inconsistent risk; computing the
 * lot size *from* a fixed risk percentage can, because it makes constant risk the default path
 * rather than a thing to be reminded about.
 *
 * Integers in, integers out, no DB, no clock, no `Date`. Its test is a table of hand-computed values,
 * one row of which is a real fill of his, checked against his broker's own figures (§4).
 *
 * ## In `shared/`, not `server/domain/` as §5 says
 *
 * §5 placed this in `server/domain/risk.ts`. That predates Part 2 §11, which requires the form to
 * show risk and R:R **as he types** — so the browser is a consumer, and D-022 is explicit about what
 * that means: `shared/` is for pure functions *both* sides need, and leaving this server-side would
 * grow a second copy on the client. Two position-size calculators is a worse defect than two money
 * parsers, which is the one D-022 was written about.
 *
 * ## The unit is per *price unit*, never "per pip"
 *
 * `value_per_unit_minor` is account-currency minor units per **1.00 price unit** per **1.00 lot**.
 * XAUUSD is 10000, meaning $100.00. Alpari calls a gold pip 0.01 while much of the industry says
 * 0.10; defining the constant per price unit removes that argument entirely, and the word "pip" does
 * not appear in this file.
 */

/** `1` is 0.01 — the scale `volume_lots_hundredths` and an R:R are held in. */
const HUNDREDTHS = 100

/** `100` is 1.00% — the scale `risk_pct_bp` is held in. */
const BASIS_POINTS = 10_000

/** What the calculator needs to know about an instrument. A row of `instruments`, narrowed. */
export interface InstrumentSpec {
  /** 100 for XAUUSD, 100000 for EURUSD. What a price is multiplied by to become an integer. */
  readonly price_scale: number
  /** Account-currency minor units per 1.00 price unit per 1.00 lot. XAUUSD: 10000, i.e. $100.00. */
  readonly value_per_unit_minor: number
  /** In hundredths of a lot: `1` is a 0.01 step. */
  readonly lot_step: number
  /** In hundredths of a lot. Below this the trade cannot be placed at all. */
  readonly min_lot: number
}

/**
 * Why a size could not be produced. **A refusal, not a fallback** (§5 rule 3).
 *
 * A stop so wide that even the minimum lot exceeds the budget has a real answer — *this trade cannot
 * be taken at this risk* — and that answer is more useful than a number arrived at by relaxing the
 * constraint the whole feature exists to hold.
 */
export type RiskRefusal = 'NO_STOP_DISTANCE' | 'BELOW_MIN_LOT'

export interface SizedPosition {
  readonly volume_lots_hundredths: number
  /**
   * The risk that will **really** be taken, after the volume was floored to the lot step (§5 rule 2).
   *
   * Never the intended budget. The two differ by the rounding, and showing the intended figure would
   * put a number on screen that is not what is at risk — which is the whole class of quiet wrongness
   * this module is here to prevent.
   */
  readonly risk_actual_minor: number
}

export type Sizing = { readonly ok: true } & SizedPosition | { readonly ok: false; readonly reason: RiskRefusal }

/**
 * Every product below is checked to land inside the exactly-representable integers.
 *
 * An assertion rather than a comment, because the worst case is not obvious: at EURUSD's scale the
 * numerator reaches ~1e12 against a ceiling of ~9e15, which is comfortable — but a mis-seeded
 * `value_per_unit_minor` or a price with too many digits would carry it over, and past that boundary
 * the arithmetic stops being exact **without any error at all**. Silent is the one thing it must not
 * be.
 */
function exact(value: number, what: string): number {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${what} is not exactly representable: ${String(value)}`)
  }
  return value
}

function assertSpec(instrument: InstrumentSpec): void {
  const { price_scale, value_per_unit_minor, lot_step, min_lot } = instrument
  for (const [name, value] of [
    ['price_scale', price_scale],
    ['value_per_unit_minor', value_per_unit_minor],
    ['lot_step', lot_step],
    ['min_lot', min_lot],
  ] as const) {
    if (!Number.isInteger(value) || value < 1) {
      throw new Error(`instrument ${name} must be a positive integer, got ${String(value)}`)
    }
  }
}

/** How far the stop is from the entry, in scaled price units. Direction does not matter here. */
export function stopDistanceScaled(entryScaled: number, stopScaled: number): number {
  return Math.abs(entryScaled - stopScaled)
}

/**
 * The money a given risk percentage of the account comes to.
 *
 * `Math.round` is §5's word. It is not load-bearing: the volume is floored afterwards, so a
 * half-minor-unit here cannot carry the realised risk above the budget. A test pins the behaviour at
 * a half boundary anyway, so that changing it is a visible decision rather than a drift.
 */
export function riskBudgetMinor(riskPctBp: number, balanceMinor: number): number {
  return Math.round(exact(riskPctBp * balanceMinor, 'risk budget') / BASIS_POINTS)
}

/**
 * The percentage a given amount of money is of the account, in basis points. With a weight `w` (CTX-1), the **base**
 * percentage that `base × w` puts that money at risk — so a volume he typed is not weighted a second time.
 */
export function riskPctBpOf(riskMinor: number, balanceMinor: number, weightBp?: number | null): number {
  if (balanceMinor === 0) return 0
  const actual = Math.round(exact(riskMinor * BASIS_POINTS, 'risk percentage') / balanceMinor)
  return weightBp === undefined || weightBp === null || weightBp === 0 ? actual : Math.round(exact(actual * BASIS_POINTS, 'base percentage') / weightBp)
}

interface PositionInput {
  readonly instrument: InstrumentSpec
  readonly entryScaled: number
  readonly stopScaled: number
}

/**
 * What a given volume actually puts at risk.
 *
 *   risk_actual_minor = distance_scaled × volume_hundredths × value_per_unit_minor
 *                       ───────────────────────────────────────────────────────────
 *                                      price_scale × 100
 *
 * **§5 writes this without the trailing 100, and that is not an error in §5** — it states the formula
 * for a volume expressed in *lots*. We store `volume_lots_hundredths`, so converting to lots is the
 * extra factor of 100. Worth spelling out: the two look like they disagree and they do not.
 *
 * Checked against the verified fill in §4 — 0.02 lot XAUUSD, 4394.12 → 4389.41, profit $9.42:
 * `471 × 2 × 10000 / (100 × 100)` = `942` minor = $9.42.
 */
export function riskForVolumeMinor(
  input: PositionInput & { readonly volumeLotsHundredths: number },
): number {
  const { instrument, entryScaled, stopScaled, volumeLotsHundredths } = input
  assertSpec(instrument)

  const distance = stopDistanceScaled(entryScaled, stopScaled)
  const numerator = exact(
    distance * volumeLotsHundredths * instrument.value_per_unit_minor,
    'risk numerator',
  )
  return Math.round(numerator / exact(instrument.price_scale * HUNDREDTHS, 'risk divisor'))
}

/**
 * The volume that risks no more than a budget — the function the whole feature is built on.
 *
 *   volume_hundredths = floor( budget_minor × price_scale × 100
 *                              ───────────────────────────────────────  ÷ lot_step ) × lot_step
 *                              distance_scaled × value_per_unit_minor
 *
 * With a weight `w` (basis points, default 1.00) the volume is `floor(… × w ÷ lot_step) × lot_step` (D-560).
 *
 * **It floors, and never rounds** (§5 rule 1). Rounding up would exceed the very budget this exists
 * to hold, quietly, in the direction that costs money — so the test table contains a case where
 * rounding to nearest would go up and breach the cap while flooring does not.
 */
export function sizeForRisk(
  input: PositionInput & { readonly riskBudgetMinor: number; readonly weightBp?: number | undefined },
): Sizing {
  const { instrument, entryScaled, stopScaled, riskBudgetMinor: budgetMinor, weightBp = BASIS_POINTS } = input
  assertSpec(instrument)

  const distance = stopDistanceScaled(entryScaled, stopScaled)
  // Not a degenerate input to be smoothed over: a stop at the entry is a trade with no risk defined,
  // and every formula below divides by this.
  if (distance === 0) return { ok: false, reason: 'NO_STOP_DISTANCE' }

  const numerator = exact(
    budgetMinor * instrument.price_scale * HUNDREDTHS,
    'volume numerator',
  )
  const denominator = exact(distance * instrument.value_per_unit_minor, 'volume denominator')

  // Floor to the step in one division rather than two, so there is no intermediate to round twice. The weight
  // (CTX-1, D-560) joins that one division — round_down_to_step(base_lots × w), never a rounded budget floored again —
  // in BigInt, because ×10000 carries EURUSD's numerator past 2^53.
  if (!Number.isInteger(weightBp) || weightBp < 0 || weightBp > BASIS_POINTS) throw new Error(`weight must be 0 … 10000 bp, got ${String(weightBp)}`)
  const divisor = exact(denominator * instrument.lot_step, 'volume divisor')
  const steps = Number((BigInt(numerator) * BigInt(weightBp)) / (BigInt(divisor) * BigInt(BASIS_POINTS)))
  const volumeLotsHundredths = steps * instrument.lot_step

  if (volumeLotsHundredths < instrument.min_lot) return { ok: false, reason: 'BELOW_MIN_LOT' }

  return {
    ok: true,
    volume_lots_hundredths: volumeLotsHundredths,
    risk_actual_minor: riskForVolumeMinor({ ...input, volumeLotsHundredths }),
  }
}

/**
 * The planned reward-to-risk, in hundredths: `200` is 2.00 R.
 *
 * Hundredths rather than basis points because two decimals is all an R:R is ever read to, and it
 * shares a scale — and a guard-test suffix — with the volume beside it. `null` when there is no stop
 * distance to divide by, which is the same refusal `sizeForRisk` makes and for the same reason.
 *
 * This is the number his data says matters most: his median **planned** R:R is 1.00 against his own
 * written 2R minimum, and 20 of 25 trades were below it. Computing it as he types is the point.
 */
export function plannedRrHundredths(
  entryScaled: number,
  stopScaled: number,
  targetScaled: number,
): number | null {
  const distance = stopDistanceScaled(entryScaled, stopScaled)
  if (distance === 0) return null

  const reward = Math.abs(targetScaled - entryScaled)
  return Math.round(exact(reward * HUNDREDTHS, 'reward') / distance)
}

/**
 * The target that sits at a given R multiple from the entry — the seed Part 2 §11 asks for (2R).
 *
 * Direction comes from where the stop is, not from a `direction` argument: the stop is already on the
 * losing side by definition, so the reward is the same distance on the other one. One less parameter
 * that can contradict the others.
 */
export function targetForR(
  entryScaled: number,
  stopScaled: number,
  rHundredths: number,
): number | null {
  const distance = stopDistanceScaled(entryScaled, stopScaled)
  if (distance === 0) return null

  const reward = Math.round(exact(distance * rHundredths, 'target reward') / HUNDREDTHS)
  return stopScaled < entryScaled ? entryScaled + reward : entryScaled - reward
}
