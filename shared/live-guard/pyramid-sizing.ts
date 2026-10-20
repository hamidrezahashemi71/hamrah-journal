import { riskForVolumeMinor, sizeForRisk, type InstrumentSpec, type Sizing } from '../risk.ts'
import { sideOfDeal, type Deal } from '../schemas/deal.ts'

/**
 * **How much a pyramid's next leg may risk — Addendum B §4's sizing, and nothing else computes it** (5L-B2). Pure,
 * integer minor units; the alerts (R11) and the sizing panel read the same functions.
 *
 *   r1     = min(per-trade risk, R / 2)          leg 1; R / 2 keeps a reserve after a stop-out
 *   q      = 1 − r1 / R0                         R0 = R at the moment leg 1 is sized
 *   risk_n = min(risk_{n−1} × q, R now)          leg n ≥ 2
 *   lots_n = the most lots, floored to the instrument's step, with
 *            stop distance × value × lots + opening commission + closing commission ≤ risk_n
 *
 * `q` is never held as a fraction of its own: it is the two integers it comes from, `(R0 − r1) / R0`, so a leg's risk
 * is one exact division, floored — a limit is not rounded in his favour. The legs then form the series
 * r1 · (1 + q + q² + …) = R0: even if no leg ever reached break-even, their risks cannot exceed the room the pyramid
 * began with.
 *
 * **The lots reserve both commissions** (owner's ruling, 2026-10-11, D-421 — §4 prints the formula without them, and
 * D-416 built it so). A leg costs the budget its entry → stop distance, what closing it will cost, and the commission
 * its opening deal paid, which is the day's realized loss (`budget.ts`). Sized on the distance alone, a leg filled at
 * exactly its lots went over its allowed risk — and, capped by the room, over the budget.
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

/** What an opening deal on the symbol paid, and for how much volume: the only commission figure there is before an entry. */
export interface CommissionReference {
  readonly paid_minor: number
  readonly volume_lots_hundredths: number
}

/**
 * **The newest opening deal of each symbol, as a commission to size from** (owner's ruling, 2026-10-11) — newest by its
 * own stamp, whatever order the read came in. Commission and fee, as `exitCostMinor` reads them; a rebate is no cost.
 * An estimate, and said to be: commission follows the notional (D-278), so a price far from that deal's moves it.
 */
export function referenceCommissions(deals: readonly Deal[]): Record<string, CommissionReference> {
  const newest: Record<string, CommissionReference> = {}
  for (const deal of [...deals].sort((a, b) => a.broker_time_unix - b.broker_time_unix || a.ticket.localeCompare(b.ticket))) {
    if (sideOfDeal(deal.entry) !== 'opening' || deal.volume_lots_hundredths <= 0) continue
    newest[deal.symbol] = { paid_minor: Math.max(0, -(deal.commission_minor + deal.fee_minor)), volume_lots_hundredths: deal.volume_lots_hundredths }
  }
  return newest
}

/** One side's commission for a volume, by the reference deal's own rate — rounded up, as a cost is. */
export function commissionForMinor(reference: CommissionReference, volumeLotsHundredths: number): number {
  return Math.ceil(exact(reference.paid_minor * volumeLotsHundredths, 'commission') / reference.volume_lots_hundredths)
}

export type LegSizing = Sizing & { readonly cost_known: boolean }

/**
 * **The lots a leg's allowed risk buys at this stop** — floored to the step, or the refusal below the minimum volume.
 * The largest volume with `entry → stop + opening commission + closing commission ≤ allowed`: the first guess is the
 * exact division, then the real figures — each with its own rounding — step it down until it holds.
 *
 * With no opening deal on the symbol to read a commission from, the lots are sized on the distance alone and
 * `cost_known` says so: nothing is made up for a symbol he has never traded.
 *
 * With the panel's weight w (CTX-1, D-560) the distance alone is `round_down_to_step(base × w)` — `sizeForRisk`'s one
 * floor — and the costs must fit the weighted allowance, floored so it is never above `allowed × w`.
 *
 * `sides` is how many commissions the allowance must hold: both for a leg's risk (D-421), **one** for the room under
 * the prop firm's open-risk limit (PROP-1, D-649) — the open risk holds what closing costs, while the opening
 * commission is realized the moment the leg fills and is no part of it.
 */
export function sizeLeg(instrument: InstrumentSpec, entryScaled: number, stopScaled: number, allowedMinor: number, reference: CommissionReference | null, weightBp = 10_000, sides: 1 | 2 = 2): LegSizing {
  const position = { instrument, entryScaled, stopScaled }
  const uncosted = sizeForRisk({ ...position, riskBudgetMinor: allowedMinor, weightBp })
  const capMinor = Math.floor((allowedMinor * weightBp) / 10_000)
  if (reference === null) return { ...uncosted, cost_known: false }
  if (!uncosted.ok) return { ...uncosted, cost_known: true }

  const costs = (volume: number): number => riskForVolumeMinor({ ...position, volumeLotsHundredths: volume }) + sides * commissionForMinor(reference, volume)
  // Per hundredth of a lot: distance × value / (scale × 100) to the stop, and sides × paid / volume in commissions.
  const toStop = exact(Math.abs(entryScaled - stopScaled) * instrument.value_per_unit_minor * reference.volume_lots_hundredths, 'sized distance')
  const inCommissions = exact(sides * reference.paid_minor * instrument.price_scale * 100, 'sized commission')
  const numerator = exact(capMinor * instrument.price_scale * 100 * reference.volume_lots_hundredths, 'sized numerator')
  let steps = Math.min(Math.floor(uncosted.volume_lots_hundredths / instrument.lot_step), Math.floor(numerator / exact((toStop + inCommissions) * instrument.lot_step, 'sized divisor')))
  while (steps > 0 && costs(steps * instrument.lot_step) > capMinor) steps -= 1

  const volume = steps * instrument.lot_step
  if (volume < instrument.min_lot) return { ok: false, reason: 'BELOW_MIN_LOT', cost_known: true }
  return { ok: true, volume_lots_hundredths: volume, risk_actual_minor: riskForVolumeMinor({ ...position, volumeLotsHundredths: volume }), cost_known: true }
}
