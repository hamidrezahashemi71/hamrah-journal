import { hc } from 'hono/client'

import type { SpecComparison } from '../../../shared/instrument-spec.ts'
import type { SpecReading } from '../../../shared/schemas/instrument-spec.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { TerminalReading } from '../../../shared/schemas/terminal.ts'
import type { TerminalAppType } from '../../../server/http/terminal.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * What the MetaTrader terminal holds right now (day 16), and what it says about the journal's instruments
 * (day 19). A typed client built from the terminal route's own type, because that route is mounted beside
 * the app rather than inside it (D-241) — D-007's guarantee, kept.
 *
 * Read on request only. No timer (`PHASE2_MT5_FILL_SPEC.md` §10). **The one write here happens only when
 * he presses the control**, and the server decides whether it is allowed — this module cannot.
 */
const terminal = hc<TerminalAppType>('/api/terminal')

export interface TerminalAnswer {
  connector_url: string | null
  reading: TerminalReading
}

export interface InstrumentAnswer {
  instrument: Instrument
  reading: SpecReading
  comparison: SpecComparison | null
  cards_priced_by_it: number
}

export interface InstrumentsAnswer {
  connector_url: string | null
  instruments: InstrumentAnswer[]
}

export async function readTerminal(signal: AbortSignal): Promise<TerminalAnswer> {
  return unwrap<TerminalAnswer>(await terminal.index.$get(undefined, { init: { signal } }))
}

export async function readInstrumentSpecs(signal: AbortSignal): Promise<InstrumentsAnswer> {
  return unwrap<InstrumentsAnswer>(await terminal.instruments.$get(undefined, { init: { signal } }))
}

/**
 * Records that a row's figures are MetaTrader's. **Changes no figure** — and the server re-reads the
 * terminal and re-decides before writing, so a verdict this screen computed seconds ago cannot become
 * a write on its own.
 */
export async function confirmInstrumentFromMt5(symbol: string): Promise<Instrument> {
  return unwrap<Instrument>(
    await terminal.instruments[':symbol'].confirm.$post({ param: { symbol } }),
  )
}
