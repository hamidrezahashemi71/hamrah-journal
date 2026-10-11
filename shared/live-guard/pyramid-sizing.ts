import { sizeForRisk, type InstrumentSpec, type Sizing } from '../risk.ts'

/**
 * **How much a pyramid's next leg may risk — Addendum B §4's sizing, and nothing else computes it** (5L-B2). Pure,
 * integer minor units; the alerts (R11) and the sizing panel read the same functions.
 *
 *   r1     = min(per-trade risk, R / 2)          leg 1; R / 2 keeps a reserve after a stop-out
 *   q      = 1 − r1 / R0                         R0 = R at the moment leg 1 is sized
 *   risk_n = min(risk_{n−1} × q, R now)          leg n ≥ 2
 *   lots_n = risk_n / (stop distance × value), floored to the instrument's lot step
 *
 * `q` is never held as a fraction of its own: it is the two integers it comes from, `(R0 − r1) / R0`, so a leg's risk
 * is one exact division, floored — a limit is not rounded in his favour. The legs then form the series
 * r1 · (1 + q + q² + …) = R0: even if no leg ever reached break-even, their risks cannot exceed the room the pyramid
 * began with.
 *
 * **The lots formula has no exit cost in it**, as §4 prints it; the room R does count what closing a leg will cost
 * (`budget.ts`). So a leg filled at exactly its lots uses its allowed risk plus that commission.
 */

/** Past 2^53 a product stops being exact with no error at all, so it is one — `risk.ts`'s own rule, for the two products here. */
function exact(value: number, what: string): number {
  if (!Number.isSafeInteger(value)) throw new Error(`${what} is not exactly representable: ${String(value)}`)
  return value
}

/** What leg 1 fixed for the legs after it: its own allowed risk, and the room there was when it was sized. */
export interface PyramidBase {
  readonly r1_minor: number
  readonly room0_minor: number
}

/** r1. With no per-trade limit on the account, half the room alone holds it. Never below zero. */
export function firstLegRiskMinor(perTradeMinor: number | null, roomMinor: number): number {
  const half = Math.floor(roomMinor / 2)
  return Math.max(0, perTradeMinor === null ? half : Math.min(perTradeMinor, half))
}

/** risk_n for n ≥ 2, from the leg before it. Never below zero, and nothing when the pyramid began with no room. */
export function nextLegRiskMinor(previousMinor: number, base: PyramidBase, roomNowMinor: number): number {
  if (base.room0_minor <= 0) return 0
  const decayed = Math.floor(exact(previousMinor * (base.room0_minor - base.r1_minor), 'leg risk') / base.room0_minor)
  return Math.max(0, Math.min(decayed, roomNowMinor))
}

/** q in hundredths, for showing only: 50 is 0.50. Floored, as the risk it stands for is. */
export function qHundredths(base: PyramidBase): number | null {
  return base.room0_minor <= 0 ? null : Math.floor(exact((base.room0_minor - base.r1_minor) * 100, 'q') / base.room0_minor)
}

/** A leg as it was recorded when first seen — or null, for a leg of the pyramid the guard has no row for. */
export type EarlierLeg = { readonly allowed_risk_minor: number | null; readonly room_before_minor: number } | null

/**
 * **The allowed risk of the leg after `earlier`** — the pyramid's legs so far, in order, each as it was recorded when
 * the leg was first seen. Null when one of them is not known: a chain with a hole is not guessed across.
 */
export function legRiskMinor(input: {
  readonly earlier: readonly EarlierLeg[]
  readonly perTradeMinor: number | null
  readonly roomMinor: number
}): number | null {
  const [first] = input.earlier
  if (first === undefined) return firstLegRiskMinor(input.perTradeMinor, input.roomMinor)
  const allowed = input.earlier.flatMap((leg) => (leg === null || leg.allowed_risk_minor === null ? [] : [leg.allowed_risk_minor]))
  const [r1_minor] = allowed
  const previous = allowed.at(-1)
  if (first === null || allowed.length !== input.earlier.length || r1_minor === undefined || previous === undefined) return null
  return nextLegRiskMinor(previous, { r1_minor, room0_minor: first.room_before_minor }, input.roomMinor)
}

/** The lots a leg's allowed risk buys at this stop, floored to the step — or the refusal, below the minimum volume. */
export function sizeLeg(instrument: InstrumentSpec, entryScaled: number, stopScaled: number, allowedMinor: number): Sizing {
  return sizeForRisk({ instrument, entryScaled, stopScaled, riskBudgetMinor: allowedMinor })
}
