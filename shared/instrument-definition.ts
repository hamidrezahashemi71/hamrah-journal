import { riskForVolumeMinor } from './risk.ts'
import type { Deal } from './schemas/deal.ts'
import type { InstrumentFill } from './schemas/instrument-fill.ts'
import type { BrokerSpec } from './schemas/instrument-spec.ts'
import type { Instrument } from './schemas/instrument.ts'

/**
 * **An account's own definition of a symbol, read from its terminal** (INSTR-1, migration 0027, D-481 …).
 *
 * Pure: no SQL, no `fs`, no clock (`CLAUDE.md` rule 8). Two questions live here and nowhere else: *which definition
 * prices this symbol on this account*, and *what may be stored from what the terminal said*.
 *
 * ## Why a definition has an owner
 *
 * Cards store no scale (D-003, D-088): a price is an integer and its instrument says what it means. Until 0027 there
 * was one row per symbol for every account, and on 2026-10-12 a second broker quoted XAUUSD to three decimals where
 * the row says two. The row could not change — that re-prices every card of the first broker — so a definition is
 * now one account's, written once from that account's own terminal and never rewritten.
 *
 * ## Why the multiplier is never chosen
 *
 * `symbol_info` gives two derivations of `value_per_unit_minor`, from the tick pair and from the contract size, and
 * on Alpari they differ by ten (D-259). Nothing in the reading says which is right, and the wrong one is every money
 * figure on the account out by that factor. So: when they agree, that is the figure; when they differ, only a closed
 * deal of this login that one of them reproduces exactly and the other does not may settle it; otherwise nothing is
 * stored (owner's ruling, 2026-10-12).
 */

/**
 * **The one lookup of a definition by symbol.** Every list of instruments in the app is ONE account's — the
 * repository has no other read and the only route is `/api/accounts/:id/instruments` — and this refuses a list that
 * is not, so a list assembled across accounts fails loudly instead of pricing a card with another broker's scale.
 * `instrument-lookup.test.ts` holds that no other file finds an instrument by its symbol.
 */
export function definitionFor<Row extends { readonly symbol: string; readonly account_id?: Instrument['account_id'] }>(instruments: readonly Row[], symbol: string | null | undefined): Row | null {
  const owners = new Set(instruments.flatMap((row) => (row.account_id === undefined ? [] : [row.account_id])))
  if (owners.size > 1) throw new Error('a list of instruments spans more than one account, so a symbol in it names no single definition')
  if (symbol === null || symbol === undefined) return null
  return instruments.find((row) => row.symbol === symbol) ?? null
}

/** The four figures a definition stores, and the reading they came from. */
export interface DefinitionFigures {
  readonly price_scale: number
  readonly value_per_unit_minor: number
  readonly lot_step: number
  readonly min_lot: number
}

export type DefinitionRefusal =
  /** The profit is paid in another currency, so the multiplier moves with a rate and no figure is a definition. */
  | { readonly reason: 'profit-currency'; readonly currencyProfit: string; readonly accountCurrency: string }
  /** A tick worth more one way than the other has no single value to store. */
  | { readonly reason: 'asymmetric-tick-value' }
  /** The largest volume the terminal names is below its smallest: the reading contradicts itself. */
  | { readonly reason: 'volume-bounds'; readonly minLot: number; readonly maxLot: number }
  /** The two derivations differ and no closed deal of this login on this symbol is in the read to settle it. */
  | { readonly reason: 'needs-a-closed-deal'; readonly fromTickValue: number; readonly fromContractSize: number }
  /** The two derivations differ and the closed deals in the read fit neither, both, or one each — nothing is proved. */
  | { readonly reason: 'deals-prove-nothing'; readonly fromTickValue: number; readonly fromContractSize: number; readonly deals: number }

export type Definition =
  /** The terminal's two derivations agree: its own description is the evidence (`value_source` MT5). */
  | { readonly state: 'from-terminal'; readonly figures: DefinitionFigures }
  /** They differ, and this closed deal paid out exactly what one of them predicts (`value_source` MANUAL). */
  | { readonly state: 'proved-by-deal'; readonly figures: DefinitionFigures; readonly fill: InstrumentFill; readonly rejected: number }
  | { readonly state: 'refused'; readonly refusals: readonly DefinitionRefusal[] }

/**
 * **A closed position as the one fill it is**, for each position of `symbol` in the read that was opened by one deal
 * and closed whole by one deal — the only shape whose profit is `distance × volume × multiplier` with nothing else in
 * it. A partial close, a reversal or a position whose opening is not in the read is left out, not approximated.
 */
export function closedFillsOf(deals: readonly Deal[], symbol: string, login: number): InstrumentFill[] {
  const positions = new Map<number, Deal[]>()
  for (const deal of deals) {
    if (deal.symbol !== symbol) continue
    positions.set(deal.position_id, [...(positions.get(deal.position_id) ?? []), deal])
  }

  const fills: InstrumentFill[] = []
  for (const [position, legs] of positions) {
    const opening = legs.find((leg) => leg.entry === 'IN')
    const closing = legs.find((leg) => leg.entry === 'OUT')
    if (legs.length !== 2 || opening === undefined || closing === undefined) continue
    if (opening.volume_lots_hundredths !== closing.volume_lots_hundredths) continue
    if (opening.price_scale !== closing.price_scale || closing.profit_minor === 0) continue
    fills.push({
      login,
      ticket: `POSITION:${String(position)}`,
      open_price_scaled: opening.price_scaled,
      close_price_scaled: closing.price_scaled,
      volume_lots_hundredths: closing.volume_lots_hundredths,
      profit_minor: closing.profit_minor,
    })
  }
  return fills
}

/**
 * **The least a deal must have paid to prove anything: 1.00 of the account's currency** (`data-integrity-reviewer`,
 * INSTR-1). The prediction is rounded to a minor unit, so a payment pins the multiplier to a window and not to a
 * point (`fill-confirms-instrument.ts`); the window is as wide, in proportion, as one minor unit is to the payment.
 * A 0.01-lot close one tick from its entry pays 1 minor, which a multiplier half or twice the true one also predicts.
 * At 100 minor the window is one percent — and the two derivations it must tell apart differ by a factor.
 */
export const LEAST_PROVING_PROFIT_MINOR = 100

/** Whether a multiplier predicts exactly what a fill paid — `fillComparisonFor`'s arithmetic, on a candidate figure. */
function predicts(figures: DefinitionFigures, fill: InstrumentFill): boolean {
  if (fill.open_price_scaled === fill.close_price_scaled) return false
  const predicted = riskForVolumeMinor({
    instrument: figures,
    entryScaled: fill.open_price_scaled,
    stopScaled: fill.close_price_scaled,
    volumeLotsHundredths: fill.volume_lots_hundredths,
  })
  return predicted === Math.abs(fill.profit_minor)
}

/**
 * **What may be stored for this symbol from this reading** — or why nothing may.
 *
 * `fills` are closed positions of the same login and symbol at the reading's own scale (`closedFillsOf`); they are
 * consulted only when the terminal's two derivations differ. A deal settles it when it fits exactly one of the two.
 * Every such deal must point the same way: one deal for each is two brokers' worth of evidence and proves nothing.
 */
export function definitionFrom(spec: BrokerSpec, fills: readonly InstrumentFill[]): Definition {
  const refusals: DefinitionRefusal[] = []
  if (spec.currency_profit !== spec.account_currency) {
    refusals.push({ reason: 'profit-currency', currencyProfit: spec.currency_profit, accountCurrency: spec.account_currency })
  }
  if (!spec.tick_value_symmetric) refusals.push({ reason: 'asymmetric-tick-value' })
  if (spec.max_lot < spec.min_lot) refusals.push({ reason: 'volume-bounds', minLot: spec.min_lot, maxLot: spec.max_lot })
  if (refusals.length > 0) return { state: 'refused', refusals }

  const figures = (multiplier: number): DefinitionFigures => ({
    price_scale: spec.price_scale,
    value_per_unit_minor: multiplier,
    lot_step: spec.lot_step,
    min_lot: spec.min_lot,
  })
  const fromTick = figures(spec.value_per_unit_minor)
  const fromContract = figures(spec.contract_value_per_unit_minor)
  if (spec.value_per_unit_minor === spec.contract_value_per_unit_minor) return { state: 'from-terminal', figures: fromTick }

  const disagreement = { fromTickValue: spec.value_per_unit_minor, fromContractSize: spec.contract_value_per_unit_minor }
  // A deal that paid too little to tell is not a deal that tells: it is left out, as a partial close is.
  const proving = fills.filter((fill) => Math.abs(fill.profit_minor) >= LEAST_PROVING_PROFIT_MINOR)
  if (proving.length === 0) return { state: 'refused', refusals: [{ reason: 'needs-a-closed-deal', ...disagreement }] }

  const forTick = proving.filter((fill) => predicts(fromTick, fill) && !predicts(fromContract, fill))
  const forContract = proving.filter((fill) => predicts(fromContract, fill) && !predicts(fromTick, fill))
  const [tickProof] = forTick
  const [contractProof] = forContract
  if (tickProof !== undefined && contractProof === undefined) {
    return { state: 'proved-by-deal', figures: fromTick, fill: tickProof, rejected: spec.contract_value_per_unit_minor }
  }
  if (contractProof !== undefined && tickProof === undefined) {
    return { state: 'proved-by-deal', figures: fromContract, fill: contractProof, rejected: spec.value_per_unit_minor }
  }
  return { state: 'refused', refusals: [{ reason: 'deals-prove-nothing', ...disagreement, deals: proving.length }] }
}

/** The single place that decides a definition may be written. The route asks this, never the client. */
export function mayDefine(definition: Definition): definition is Exclude<Definition, { state: 'refused' }> {
  return definition.state !== 'refused'
}
