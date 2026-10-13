import { definitionFor } from '../../../shared/instrument-definition.ts'
import { riskForVolumeMinor, riskPctBpOf, type InstrumentSpec } from '../../../shared/risk.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { ScenarioMember } from '../../../shared/schemas/scenario.ts'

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
 * ## Either/or alternatives are one risk, until one of them is taken (PLAN-1, owner's ruling 2026-10-13)
 *
 * Two plans drawn from one read — "sell high" or "buy the pullback" — will not both be taken, so adding them says he
 * has twice the risk he has. **While none of a group is filled, the group counts once, at its largest open member.**
 * Once one is filled the choice is made: an alternative still open beside it is a second position waiting to happen,
 * and every open member counts in full. The filled one is a trade by then, and was never in this sum.
 *
 * A grouped plan with no price adds nothing, as an ungrouped one adds nothing; the largest is the largest of those
 * that can be priced.
 *
 * Derived on every render from the list the strip already has; nothing is stored (D-003).
 */

/** Just what a plan's money risk needs. */
export type OpenPlanFacts = Pick<
  Card,
  'id' | 'symbol' | 'entry_price_scaled' | 'stop_price_scaled' | 'volume_lots_hundredths'
> & { readonly scenario_group_id?: string | null }

/** Just what the group rule reads of an alternative: which group, and what has become of it. */
export type ScenarioFacts = Pick<ScenarioMember, 'group_id' | 'state'>

type Definitions = readonly (InstrumentSpec & { readonly symbol: string })[]

export interface OpenRisk {
  /** Account-currency minor units at risk across the counted plans. */
  readonly riskMinor: number
  /** How many plans contributed. */
  readonly counted: number
  /** How many either/or groups were counted once, at their largest — so the strip can say so. */
  readonly groupedOnce: number
}

/** What the form shows for the plan being written: its figure on screen stands in for the one saved. */
export interface PlanOnScreen {
  /** The card being edited; `undefined` for a new one, which is in no group yet. */
  readonly id: string | undefined
  readonly riskMinor: number
}

/**
 * The money at risk across open plans. `excludeId` leaves one plan out. `scenarios` is the account's either/or
 * groups; told of none, every plan is counted in full — a plan's own column alone never hides its risk.
 */
export function openRiskOf(plans: readonly OpenPlanFacts[], instruments: Definitions, excludeId?: string, scenarios: readonly ScenarioFacts[] = []): OpenRisk {
  return combined(pricedRisks(plans.filter((plan) => plan.id !== excludeId), instruments), scenarios)
}

/**
 * **The total with the plan on screen in it** — what the plan form says before he saves. The plan being edited
 * counts by the figure the form shows, in the group it is saved in; a new plan stands alone until it is saved and
 * joined. `others` is how many OTHER plans the total holds, which is what the sentence names.
 */
export function openRiskWith(
  plans: readonly OpenPlanFacts[],
  instruments: Definitions,
  onScreen: PlanOnScreen,
  scenarios: readonly ScenarioFacts[] = [],
): OpenRisk & { readonly others: number } {
  const others = pricedRisks(plans.filter((plan) => plan.id !== onScreen.id), instruments)
  const group = plans.find((plan) => plan.id === onScreen.id)?.scenario_group_id ?? null
  return { ...combined([...others, { group, riskMinor: onScreen.riskMinor }], scenarios), others: others.length }
}

interface PlanRisk {
  readonly group: string | null
  readonly riskMinor: number
}

/** Each plan that can be priced, as the money it risks. */
function pricedRisks(plans: readonly OpenPlanFacts[], instruments: Definitions): PlanRisk[] {
  return plans.flatMap((plan): PlanRisk[] => {
    const { symbol, entry_price_scaled: entry, stop_price_scaled: stop, volume_lots_hundredths: volume } = plan
    const instrument = definitionFor(instruments, symbol)
    if (instrument === null || entry === null || stop === null || volume === null) return []
    return [{ group: plan.scenario_group_id ?? null, riskMinor: riskForVolumeMinor({ instrument, entryScaled: entry, stopScaled: stop, volumeLotsHundredths: volume }) }]
  })
}

/**
 * The sum, with each either/or group counted once at its largest while none of it is filled, and in full once one is.
 * A group the account's list does not hold is not a group here: its plans are counted in full.
 */
function combined(risks: readonly PlanRisk[], scenarios: readonly ScenarioFacts[]): OpenRisk {
  const known = new Set(scenarios.map((member) => member.group_id))
  const filled = new Set(scenarios.filter((member) => member.state === 'filled').map((member) => member.group_id))
  const largest = new Map<string, { riskMinor: number; members: number }>()
  let riskMinor = 0
  for (const risk of risks) {
    if (risk.group === null || !known.has(risk.group) || filled.has(risk.group)) {
      riskMinor += risk.riskMinor
      continue
    }
    const held = largest.get(risk.group)
    // The first member of a group is its largest so far — never "larger than nothing, read as zero".
    largest.set(risk.group, held === undefined ? { riskMinor: risk.riskMinor, members: 1 } : { riskMinor: Math.max(held.riskMinor, risk.riskMinor), members: held.members + 1 })
  }
  for (const group of largest.values()) riskMinor += group.riskMinor
  return { riskMinor, counted: risks.length, groupedOnce: [...largest.values()].filter((group) => group.members > 1).length }
}

/**
 * That money as a percentage of the balance **now**, in basis points — `null` when the balance is unknown or not
 * above zero, where there is no honest percentage (D-102). The money still stands on its own.
 */
export function openRiskPctBp(riskMinor: number, balanceMinor: number | null): number | null {
  return balanceMinor === null || balanceMinor <= 0 ? null : riskPctBpOf(riskMinor, balanceMinor)
}
