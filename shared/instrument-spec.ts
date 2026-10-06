import type { BrokerSpec } from './schemas/instrument-spec.ts'
import type { Instrument } from './schemas/instrument.ts'

/**
 * **Whether the broker's specification may replace the journal's row** (day 19).
 *
 * Pure: no SQL, no `fs`, no clock (`CLAUDE.md` rule 8), the same shape as `shared/terminal-fill.ts`.
 * Everything here is a decision about two sets of numbers from two machines, and every one of them has
 * to be checkable by hand — because the figure at stake, `value_per_unit_minor`, is the multiplier that
 * turns every price distance in the journal into money.
 *
 * ## Why this refuses far more than it confirms
 *
 * **The numbers are derived, never stored (D-003).** There is no column holding "the money at risk on
 * this card"; every such figure is computed from the `instruments` row *at the moment it is shown*. So
 * changing that row does not change what the journal records going forward — it **retroactively changes
 * the risk displayed on every card already written**. A screen that quietly did that would be rewriting
 * history with a button.
 *
 * Hence: nothing here writes, nothing here picks a winner between two disagreeing numbers, and the only
 * outcome that permits a write leaves every number exactly as it was.
 */

/**
 * Why the broker's specification cannot be adopted. Each names **which two values disagree**, because a
 * refusal he cannot act on is a dead end with a polite tone (`FARSI_COPY_REVIEW.md` §22's rule).
 */
export type SpecRefusal =
  /**
   * The broker's symbol is not a row in `instruments`. Never guessed — D-252's rule, unchanged.
   *
   * **`#/terminal` cannot produce this one**, and that is a property of the caller rather than of this
   * function: that screen asks about the rows the journal already holds, so the instrument is never
   * absent, and a reply about a *different* symbol is a connector defect there (`server/http/terminal.ts`).
   * It stays because this is a decision about two sets of numbers and not a view model — the §15 editing
   * dialog and any second caller start from a broker symbol, where absence is the ordinary answer.
   */
  | { reason: 'unknown-instrument'; symbol: string }
  /**
   * The profit currency is not the account's, so the tick value moves with an exchange rate and today's
   * number is a snapshot presented as a specification.
   */
  | { reason: 'profit-currency'; currencyProfit: string; accountCurrency: string }
  /** A tick worth more one way than the other has no single value to store. */
  | { reason: 'asymmetric-tick-value' }
  /**
   * **The broker contradicts itself, and this is the one that fires on his terminal today.**
   *
   * Its tick pair says 1000 and its contract size says 10000. It is a refusal rather than a preference
   * because nothing in `symbol_info` says which of the two used which convention — and picking the wrong
   * one is not a wrong label, it is every money-at-risk figure in the journal out by a factor of ten,
   * looking exactly like a real number.
   */
  | { reason: 'contract-size-disagrees'; fromTickValue: number; fromContractSize: number }

/** One row of the comparison: what each side says, and whether they agree. */
export interface SpecField {
  readonly field: 'price_scale' | 'value_per_unit_minor' | 'lot_step' | 'min_lot'
  readonly broker: number
  readonly journal: number
  readonly equal: boolean
}

/**
 * - `confirmable` — every field equal and no refusal. The only verdict that permits a write, and it
 *   changes no number: it records that a hand-checked figure is now a broker-checked one.
 * - `differs` — representable, but a field disagrees. **Nothing is written from this screen today.**
 *   Whether to apply such a change retroactively, version the row, or snapshot risk onto cards is a
 *   decision with real consequences for existing cards, and it is the owner's, not this function's.
 * - `refused` — one of the four above.
 */
export type SpecVerdict = 'confirmable' | 'differs' | 'refused'

export interface SpecComparison {
  readonly verdict: SpecVerdict
  /** Always present, even when refused — he should see the numbers that produced the refusal. */
  readonly fields: readonly SpecField[]
  /** Every refusal that applies, not just the first: two reasons to stop are not one reason to stop. */
  readonly refusals: readonly SpecRefusal[]
}

/** The journal's row is the second opinion here, so its four numbers are read in a fixed order. */
function fieldsOf(spec: BrokerSpec, instrument: Instrument): SpecField[] {
  const pairs = [
    ['price_scale', spec.price_scale, instrument.price_scale],
    ['value_per_unit_minor', spec.value_per_unit_minor, instrument.value_per_unit_minor],
    ['lot_step', spec.lot_step, instrument.lot_step],
    ['min_lot', spec.min_lot, instrument.min_lot],
  ] as const

  return pairs.map(([field, broker, journal]) => ({ field, broker, journal, equal: broker === journal }))
}

/**
 * **What the terminal proposes for one instrument, and whether he may accept it.**
 *
 * `instrument` is the journal's row for the broker's symbol, or `null` when there is none — the caller
 * looks it up by **exact** match and nothing else, the rule D-252 settled and this function does not
 * relax: `XAUUSD.m` and `XAUUSD` may be one market with a different contract size.
 */
export function specComparisonFor(spec: BrokerSpec, instrument: Instrument | null): SpecComparison {
  if (instrument === null) {
    return { verdict: 'refused', fields: [], refusals: [{ reason: 'unknown-instrument', symbol: spec.symbol }] }
  }

  const refusals: SpecRefusal[] = []

  if (spec.currency_profit !== spec.account_currency) {
    refusals.push({
      reason: 'profit-currency',
      currencyProfit: spec.currency_profit,
      accountCurrency: spec.account_currency,
    })
  }

  if (!spec.tick_value_symmetric) refusals.push({ reason: 'asymmetric-tick-value' })

  if (spec.value_per_unit_minor !== spec.contract_value_per_unit_minor) {
    refusals.push({
      reason: 'contract-size-disagrees',
      fromTickValue: spec.value_per_unit_minor,
      fromContractSize: spec.contract_value_per_unit_minor,
    })
  }

  const fields = fieldsOf(spec, instrument)

  // Order matters: a refusal outranks a difference. A specification the app has just said it cannot
  // trust must not also be offered as "only one field differs" — that reads as a smaller problem.
  if (refusals.length > 0) return { verdict: 'refused', fields, refusals }
  if (fields.some((one) => !one.equal)) return { verdict: 'differs', fields, refusals }
  return { verdict: 'confirmable', fields, refusals }
}

/** The single place that decides a write is permitted. The route asks this, never the client. */
export function mayConfirm(comparison: SpecComparison): boolean {
  return comparison.verdict === 'confirmable'
}
