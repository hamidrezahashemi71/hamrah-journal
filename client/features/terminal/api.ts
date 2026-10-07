import { hc } from 'hono/client'

import type { FillComparison } from '../../../shared/fill-confirms-instrument.ts'
import type { SpecComparison } from '../../../shared/instrument-spec.ts'
import type { InstrumentFill } from '../../../shared/schemas/instrument-fill.ts'
import type { SpecReading } from '../../../shared/schemas/instrument-spec.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { TerminalReading } from '../../../shared/schemas/terminal.ts'
import type { DealsAnswer } from '../../../server/http/terminal-deals.ts'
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

/**
 * **The day's executed deals, and what the journal would make of each** (day 21).
 *
 * A separate call from `readTerminal`, and deliberately so: `/snapshot` is what the terminal holds *now*
 * and this is what it *did*. `#/terminal`'s page has no business reading a trading history to list open
 * orders, and this read waits ~1.5 s inside the connector while the broker's quote is watched moving.
 *
 * Every verdict in the answer was computed on the **server** (`terminal-deals.ts`): a screen's verdict is
 * seconds old by the time a control is pressed, and the next thing that happens is a write.
 */
export async function readDeals(day: string, accountId: string, signal: AbortSignal): Promise<DealsAnswer> {
  return unwrap<DealsAnswer>(
    await terminal.deals.$get({ query: { day, account: accountId } }, { init: { signal } }),
  )
}

export async function readInstrumentSpecs(signal: AbortSignal): Promise<InstrumentsAnswer> {
  return unwrap<InstrumentsAnswer>(await terminal.instruments.$get(undefined, { init: { signal } }))
}

/**
 * Records that a row's figures are MetaTrader's. **Changes no figure** — and the server re-reads the
 * terminal and re-decides before writing, so a verdict this screen computed seconds ago cannot become
 * a write on its own.
 */
export async function confirmInstrumentFromMt5(symbol: string): Promise<FillConfirmResult> {
  const response = await terminal.instruments[':symbol'].confirm.$post({ param: { symbol } })
  if (response.ok) return { ok: true, instrument: await response.json() }

  /*
    **It no longer goes through `unwrap`, for the reason the fill route never did** (D-272). `unwrap`
    turns a refusal into a thrown `Error` carrying the server's ENGLISH `error` string, which the screen
    then prints as-is — and since this control can now be refused because a fill already proves the row,
    that refusal has to be sayable in Farsi, with the fill named. A refusal he cannot read is a dead end
    with a polite tone (`FARSI_COPY_REVIEW.md` §22's rule).
  */
  const body = ((await response.json().catch(() => null)) ?? {}) as Record<string, unknown>
  if ('fill' in body) {
    return { ok: false, refusal: { reason: 'already-proved-by-a-fill', fill: body.fill as InstrumentFill } }
  }
  return { ok: false, refusal: { reason: 'other', error: typeof body.error === 'string' ? body.error : String(response.status) } }
}

/**
 * **Why a fill confirmation is not `unwrap`ped** (day 20).
 *
 * `unwrap` turns a refusal into a thrown `Error` carrying the server's English `error` string. That is
 * right for a failure, and wrong here: on this route **the refusal is the answer**. He needs to see that
 * the journal works the fill out to $5.26 where he entered $0.53, in his own language, which means the
 * numbers have to survive the trip as numbers.
 *
 * So the four outcomes are a union, and the screen words each of them itself.
 */
export type FillConfirmRefusal =
  /** The fill does not prove the figure — carries both sides of the arithmetic. */
  | { readonly reason: 'comparison'; readonly comparison: FillComparison }
  /** The terminal is logged in to a different account from the one the fill claims. */
  | { readonly reason: 'wrong-account'; readonly terminalLogin: number; readonly claimedLogin: number }
  /** No terminal to assert the login against. */
  | { readonly reason: 'terminal'; readonly reading: TerminalReading }
  /** A fill already proves this row, and evidence is never replaced (D-272). Carries the fill that stands. */
  | { readonly reason: 'already-proved-by-a-fill'; readonly fill: InstrumentFill }
  /** Anything else the server said, shown as it said it rather than guessed at. */
  | { readonly reason: 'other'; readonly error: string }

export type FillConfirmResult =
  | { readonly ok: true; readonly instrument: Instrument }
  | { readonly ok: false; readonly refusal: FillConfirmRefusal }

/**
 * Records that a real fill proved a row's figures. **Changes no figure** — and the server re-reads the
 * terminal, re-asserts the login and re-does the arithmetic before writing, so nothing this screen
 * computed can become a write on its own.
 */
export async function confirmInstrumentFromFill(symbol: string, fill: InstrumentFill): Promise<FillConfirmResult> {
  /*
    The body rides in `init` rather than as `json`, and that is a deliberate choice rather than a
    workaround. Hono's RPC client only types a request body when the route declares a validator, and the
    only validators for this stack come from `@hono/zod-validator` — a dependency, which `CLAUDE.md`
    says must earn a line in `ARCHITECTURE.md` saying what it replaced. It would replace one
    `safeParse` call. So the route parses `InstrumentFillSchema` itself, and what the typed client still
    buys is the part worth having: this **path** is checked at compile time, so renaming the route
    breaks the build rather than the screen. The body is typed by `InstrumentFill` on the way in and by
    the same schema on the way out of the wire — the shared shape is the contract, as it is everywhere
    else here (D-007's spirit, through `shared/` rather than through Hono).
  */
  const response = await terminal.instruments[':symbol']['confirm-fill'].$post(
    { param: { symbol } },
    { init: { body: JSON.stringify(fill), headers: { 'Content-Type': 'application/json' } } },
  )

  // No assertion: the typed client already knows a 200 here is an `Instrument`, which is the part of
  // D-007 this call keeps.
  if (response.ok) return { ok: true, instrument: await response.json() }

  const body = ((await response.json().catch(() => null)) ?? {}) as Record<string, unknown>
  if ('fill' in body) {
    return { ok: false, refusal: { reason: 'already-proved-by-a-fill', fill: body.fill as InstrumentFill } }
  }
  if ('comparison' in body) {
    return { ok: false, refusal: { reason: 'comparison', comparison: body.comparison as FillComparison } }
  }
  if ('terminal_login' in body) {
    return {
      ok: false,
      refusal: {
        reason: 'wrong-account',
        terminalLogin: Number(body.terminal_login),
        claimedLogin: Number(body.claimed_login),
      },
    }
  }
  if ('reading' in body) return { ok: false, refusal: { reason: 'terminal', reading: body.reading as TerminalReading } }
  return { ok: false, refusal: { reason: 'other', error: typeof body.error === 'string' ? body.error : String(response.status) } }
}
