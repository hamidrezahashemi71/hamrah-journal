import { fillComparisonFor, fillConfirmationOf, mayConfirmFromFill } from './fill-confirms-instrument.ts'
import { definitionFrom, LEAST_PROVING_PROFIT_MINOR, type DefinitionFigures, type DefinitionRefusal } from './instrument-definition.ts'
import { riskForVolumeMinor } from './risk.ts'
import type { InstrumentFill } from './schemas/instrument-fill.ts'
import type { BrokerSpec } from './schemas/instrument-spec.ts'
import type { Instrument } from './schemas/instrument.ts'

/**
 * **What the journal may confirm about a symbol by itself** (TERM-1 items 1–2, D-831, D-832). Pure: no SQL, no clock.
 *
 * The owner's ruling of 2026-10-30: "automate without the user wherever possible". Two automatic confirmations, and
 * neither trusts a figure without a fill that proves it (D-259 kept):
 *
 * 1. **Reuse by broker server** — a confirmation on another login of the SAME server, for the same symbol at the same
 *    digits and contract size, is evidence for this login too: its fill is judged against THIS login's reading, by the
 *    same exact-prediction check (`definitionFrom`), and only if it proves the figure is it written (D-831).
 * 2. **The first proving fill** — a closed deal of this login of at least `LEAST_PROVING_PROFIT_MINOR` that predicts
 *    exactly one figure confirms it, as the press on «ثبت مشخصات» would have.
 *
 * A deal that proves nothing — it fits neither figure, or both ways — is never settled by choosing: it is ONE question
 * on the checklist, «با معاملهٔ بعدی دوباره بسنجم؟», with what each figure predicts and what was paid (D-832).
 */

/** Why another login's confirmation was not taken for this one. */
export type ReuseRefusal = 'digits' | 'contract' | 'sources-disagree' | 'not-proved'

export type Reuse =
  | { readonly ok: true; readonly figures: DefinitionFigures; readonly fill: InstrumentFill }
  | { readonly ok: false; readonly reason: ReuseRefusal }

/** A deal that proves nothing, as the one question asks it: what each figure predicts, and what was paid. */
export interface Unproved {
  readonly ticket: string
  readonly predicted_minor: readonly number[]
  readonly paid_minor: number
}

export type FillVerdict =
  /** Write this: the figures, with this fill as their evidence. */
  | { readonly act: 'confirm'; readonly figures: DefinitionFigures; readonly fill: InstrumentFill }
  | { readonly act: 'ask'; readonly unproved: Unproved }
  /** Nothing to do: no fill pays enough to tell, or the reading itself refuses (the page says which). */
  | { readonly act: 'wait' }

const figuresOf = (row: Instrument): DefinitionFigures => ({ price_scale: row.price_scale, value_per_unit_minor: row.value_per_unit_minor, lot_step: row.lot_step, min_lot: row.min_lot })
const keyOf = (row: Instrument): string => `${String(row.price_scale)}|${String(row.spec_contract_value_per_unit_minor)}|${String(row.value_per_unit_minor)}`
const predictedBy = (figures: DefinitionFigures, fill: InstrumentFill): number =>
  riskForVolumeMinor({ instrument: figures, entryScaled: fill.open_price_scaled, stopScaled: fill.close_price_scaled, volumeLotsHundredths: fill.volume_lots_hundredths })
const proving = (fills: readonly InstrumentFill[]): InstrumentFill[] =>
  fills.filter((fill) => Math.abs(fill.profit_minor) >= LEAST_PROVING_PROFIT_MINOR && fill.open_price_scaled !== fill.close_price_scaled)

/**
 * The deals he answered «بله» about (D-832): **they leave the question, never the evidence** (`data-integrity-reviewer`,
 * TERM-1 S1). Taking a deal out of what is judged would let the remaining one decide — "which figure?" answered by
 * elimination, which D-483 forbids. So a deal set aside is still judged; it is only not asked about again.
 */
export type SetAside = ReadonlySet<string>
const NOTHING_SET_ASIDE: SetAside = new Set()

/**
 * **Another login's confirmation, judged for this one** (item 1). `sources` are the MANUAL rows of other accounts whose
 * reading was taken on the same server as `spec` (`server-confirmations.ts`); all of them must say the same. `own` are
 * this login's closed fills of the symbol at the reading's scale: judged beside the source's, so a trade of his that
 * fits the other figure leaves nothing proved (`definitionFrom`'s one-each-way rule) and the source is not taken.
 */
export function reuseFor(spec: BrokerSpec, sources: readonly Instrument[], own: readonly InstrumentFill[] = []): Reuse {
  const [source] = sources
  if (source === undefined || new Set(sources.map(keyOf)).size > 1) return { ok: false, reason: 'sources-disagree' }
  if (spec.price_scale !== source.price_scale) return { ok: false, reason: 'digits' }
  if (spec.contract_value_per_unit_minor !== source.spec_contract_value_per_unit_minor) return { ok: false, reason: 'contract' }
  const fill = fillConfirmationOf(source)
  if (fill === null) return { ok: false, reason: 'not-proved' }
  const verdict = firstFillFor(spec, [fill, ...own])
  return verdict.act === 'confirm' && verdict.figures.value_per_unit_minor === source.value_per_unit_minor
    ? { ok: true, figures: verdict.figures, fill: verdict.fill }
    : { ok: false, reason: 'not-proved' }
}

/**
 * **A symbol this account does not define yet, from this login's closed fills** (item 2) — ALL of them in the read:
 * the caller hands the account's whole history (`historyWindowFor`), never a day's, so no contradiction falls outside
 * what is judged. The terminal's two derivations disagreeing is settled only by `definitionFrom` (a deal that fits
 * exactly one, and none the other); agreeing, the first proving deal must still predict the figure exactly.
 */
export function firstFillFor(spec: BrokerSpec, fills: readonly InstrumentFill[], aside: SetAside = NOTHING_SET_ASIDE): FillVerdict {
  const definition = definitionFrom(spec, fills)
  if (definition.state === 'proved-by-deal') return { act: 'confirm', figures: definition.figures, fill: definition.fill }
  const evidence = proving(fills)
  if (definition.state === 'from-terminal') {
    // One figure, as a held row has: a proving deal that pays otherwise is against it — the one question, never a
    // confirmation past it (`rowFillFor`'s rule, `data-integrity-reviewer`'s second M1). MANUAL is final, so it waits.
    const fitsIt = (fill: InstrumentFill): boolean => predictedBy(definition.figures, fill) === Math.abs(fill.profit_minor)
    const against = evidence.filter((fill) => !fitsIt(fill))
    const fits = evidence.find(fitsIt)
    if (against.length === 0) return fits === undefined ? { act: 'wait' } : { act: 'confirm', figures: definition.figures, fill: fits }
    const asked = against.find((fill) => !aside.has(fill.ticket))
    return asked === undefined ? { act: 'wait' } : { act: 'ask', unproved: unprovedOf(asked, [predictedBy(definition.figures, asked)]) }
  }
  const prove = definition.refusals.find((refusal): refusal is Extract<DefinitionRefusal, { reason: 'deals-prove-nothing' }> => refusal.reason === 'deals-prove-nothing')
  const asked = evidence.find((fill) => !aside.has(fill.ticket))
  if (prove === undefined || asked === undefined) return { act: 'wait' }
  const by = (value: number): number => predictedBy({ price_scale: spec.price_scale, value_per_unit_minor: value, lot_step: spec.lot_step, min_lot: spec.min_lot }, asked)
  return { act: 'ask', unproved: unprovedOf(asked, [by(prove.fromTickValue), by(prove.fromContractSize)]) }
}

/**
 * **A row the account already holds, not yet proved by a fill** (SEEDED or MT5): confirmed by a proving fill it
 * predicts exactly — no figure moves (`confirmFromFill`, D-272) — and only while NO proving fill disagrees with it.
 * A row has one figure, so a trade that pays otherwise is evidence against it: the one question, never a confirmation
 * past it (`data-integrity-reviewer` M2). Set aside, that deal is not asked about again — and still not overruled.
 */
export function rowFillFor(row: Instrument, fills: readonly InstrumentFill[], aside: SetAside = NOTHING_SET_ASIDE): FillVerdict {
  if (row.value_source === 'MANUAL') return { act: 'wait' }
  const evidence = proving(fills)
  const against = evidence.filter((fill) => !mayConfirmFromFill(fillComparisonFor(row, fill)))
  const fits = evidence.find((fill) => mayConfirmFromFill(fillComparisonFor(row, fill)))
  if (against.length === 0) return fits === undefined ? { act: 'wait' } : { act: 'confirm', figures: figuresOf(row), fill: fits }
  const asked = against.find((fill) => !aside.has(fill.ticket))
  return asked === undefined ? { act: 'wait' } : { act: 'ask', unproved: unprovedOf(asked, [predictedBy(figuresOf(row), asked)]) }
}

const unprovedOf = (fill: InstrumentFill, predicted_minor: readonly number[]): Unproved => ({ ticket: fill.ticket, predicted_minor, paid_minor: Math.abs(fill.profit_minor) })
