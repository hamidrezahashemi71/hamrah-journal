import { z } from 'zod'

import { reuseFor, type Reuse, type ReuseRefusal } from '../instrument-auto.ts'
import type { BrokerSpec } from '../schemas/instrument-spec.ts'
import { InstrumentSchema, type Instrument } from '../schemas/instrument.ts'
import { SymbolSchema } from '../schemas/primitives.ts'
import type { JournalInstance } from './instance.ts'

/**
 * **His journal's trade-proved definition of the played symbol, handed to the simulator's journal at its start**
 * (UX-7 item 9, D-841). The SIM journal never opens his database (SIM-D2): his journal's supervisor reads its own rows
 * and posts them here, and the SIM journal judges them against ITS OWN reading of the replay — the same judge as a
 * second login of one broker server (`reuseFor`, D-831), with the server left out: the replay's server is a placeholder
 * (C2), so what must agree is what a figure depends on, the digits and the contract size (owner, 2026-10-31).
 */
export const SIM_WORK_INSTRUMENTS_API = '/api/sim/work-instruments'

export const WorkInstrumentsSchema = z.strictObject({
  symbol: SymbolSchema,
  /** His journal's MANUAL rows of the symbol, newest first — every account's, archived ones too (a proof stays one). */
  sources: z.array(InstrumentSchema).max(64),
})
export type WorkInstruments = z.infer<typeof WorkInstrumentsSchema>

/** What the SIM journal did with them — said in the simulator's checklist when it is a refusal. */
export type WorkCopyOutcome =
  | { readonly outcome: 'copied'; readonly from_login: number; readonly ticket: string }
  /** The practice account already defines the symbol: nothing is written over it (D-272). */
  | { readonly outcome: 'held' }
  /** His journal has no trade-proved definition of it: the simulator waits for its own, as before. */
  | { readonly outcome: 'none' }
  /** The replay's reading, or the account it is bound to, could not be had: nothing judged, asked again next start. */
  | { readonly outcome: 'unread' }
  | { readonly outcome: 'refused'; readonly reason: ReuseRefusal; readonly from_login: number }

/** A refusal names the login whose proof was judged — the newest at the replay's digits and contract, else the newest. */
export type WorkCopy =
  | Extract<Reuse, { ok: true }>
  | { readonly ok: false; readonly reason: ReuseRefusal; readonly from_login: number }
  | { readonly ok: false; readonly reason: 'none' }

/**
 * Pure. The sources of this symbol proved by a fill (MANUAL) and read with a contract size; of those at the reading's
 * digits and contract, the newest is judged by `reuseFor` — its fill must still price the simulator's own figure.
 * None at both: refused on what differs (the digits first, as the figure is read in them).
 */
export function workCopyFor(spec: BrokerSpec, sources: readonly Instrument[]): WorkCopy {
  const proved = sources.filter((row) => row.symbol === spec.symbol && row.value_source === 'MANUAL' && row.spec_contract_value_per_unit_minor !== null)
  if (proved.length === 0) return { ok: false, reason: 'none' }
  const matching = proved.filter((row) => row.price_scale === spec.price_scale && row.spec_contract_value_per_unit_minor === spec.contract_value_per_unit_minor)
  const newestOf = (rows: readonly Instrument[]): Instrument | undefined => [...rows].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]
  const newest = newestOf(matching)
  if (newest === undefined) {
    const from_login = newestOf(proved)?.fill_login ?? spec.account_login
    return { ok: false, reason: proved.some((row) => row.price_scale === spec.price_scale) ? 'contract' : 'digits', from_login }
  }
  const reuse = reuseFor(spec, [newest])
  return reuse.ok ? reuse : { ok: false, reason: reuse.reason, from_login: newest.fill_login ?? spec.account_login }
}

/**
 * **A row his journal handed over** (D-842) — said «از ژورنال کار», with no column for it: in the simulator's journal,
 * proved by a fill on a login no account of that journal holds. The simulator's journal holds practice accounts only
 * (`refuseOtherInstanceAccounts`), so such a login can only be one of his; in his own journal nothing is ever this.
 */
export function fromWorkJournal(instance: JournalInstance, row: Instrument, journalLogins: ReadonlySet<number>): boolean {
  return instance === 'SIM' && row.value_source === 'MANUAL' && row.fill_login !== null && !journalLogins.has(row.fill_login)
}
