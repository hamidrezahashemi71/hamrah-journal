import { definitionFor } from '../../../shared/instrument-definition.ts'
import { riskForVolumeMinor, riskPctBpOf, type InstrumentSpec } from '../../../shared/risk.ts'
import type { Card } from '../../../shared/schemas/card.ts'

/**
 * **What the open plans have at risk, together** — `TRADING_MATH_AUDIT_AND_PLACEMENT.md` §3.2 (14, D-204).
 *
 * ## It sums money, never the percentages on the cards
 *
 * Each plan's percentage is measured against `balance_at_plan_minor` — the balance when *that* plan was written. Two
 * plans of 1.00% written at $10,000 and at $5,000 are $100 and $50: 1.50% of a $10,000 account, not the 2.00% their
 * labels add up to. So each plan contributes `volume × stop distance × value per unit` — `riskForVolumeMinor`, the
 * function its own card prints with — and the total is divided once, by the balance now.
 *
 * ## What it counts, and what it cannot
 *
 * A plan contributes when it has an entry, a stop, a size and a known instrument. The strip also lists plans with
 * only part of a position (`POSITION_FACT_COLUMNS`); those add nothing, and the strip says so in words.
 *
 * **It is risk in open plans, not account exposure.** A recorded `#trade` whose result was never written is live
 * risk too, and the schema cannot tell it from a closed one — there is no trade→result link. The label says it.
 *
 * Derived on every render from the list the strip already has; nothing is stored (D-003).
 */

/** Just what a plan's money risk needs. */
export type OpenPlanFacts = Pick<
  Card,
  'id' | 'symbol' | 'entry_price_scaled' | 'stop_price_scaled' | 'volume_lots_hundredths'
>

export interface OpenRisk {
  /** Account-currency minor units at risk across the counted plans. */
  readonly riskMinor: number
  /** How many plans contributed. */
  readonly counted: number
}

/**
 * The money at risk across open plans. `excludeId` leaves one plan out — the one being edited, whose own figure
 * the form adds from what is on screen rather than from what was saved.
 */
export function openRiskOf(
  plans: readonly OpenPlanFacts[],
  instruments: readonly (InstrumentSpec & { readonly symbol: string })[],
  excludeId?: string,
): OpenRisk {
  let riskMinor = 0
  let counted = 0
  for (const plan of plans) {
    if (plan.id === excludeId) continue
    const { symbol, entry_price_scaled: entry, stop_price_scaled: stop, volume_lots_hundredths: volume } = plan
    const instrument = definitionFor(instruments, symbol)
    if (instrument === null || entry === null || stop === null || volume === null) continue
    riskMinor += riskForVolumeMinor({ instrument, entryScaled: entry, stopScaled: stop, volumeLotsHundredths: volume })
    counted += 1
  }
  return { riskMinor, counted }
}

/**
 * That money as a percentage of the balance **now**, in basis points — `null` when the balance is unknown or not
 * above zero, where there is no honest percentage (D-102). The money still stands on its own.
 */
export function openRiskPctBp(riskMinor: number, balanceMinor: number | null): number | null {
  return balanceMinor === null || balanceMinor <= 0 ? null : riskPctBpOf(riskMinor, balanceMinor)
}
