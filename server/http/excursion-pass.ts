import type { Account } from '../../shared/schemas/account.ts'
import { sideOfDeal, type Deal } from '../../shared/schemas/deal.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { fillExcursions, listBlankTradesOfPositions, type ExcursionFill } from '../repository/card-excursion.ts'
import { listInstruments } from '../repository/instruments.ts'
import type { BarsSource } from '../terminal/bars-source.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { readExcursions } from '../terminal/excursion-read.ts'

/**
 * **After a position's last exit, its `#trade` takes how far it went** (EXIT-PRICE part 2, D-477) — the one pass the
 * day sync, "sync what's missing" and the automatic recording all run, after their own writes are done.
 *
 * It is given the deals in hand and the closing deals this sync or this look is about. For each position among those
 * closings it finds the live `#trade` that still holds no figures, reads its bars, and fills the four columns — blank
 * only, once (`card-excursion.ts`).
 *
 * **It never fails what called it.** A missing connector, a connector from before `/bars`, bars the broker no longer
 * keeps, a position still partly open: each leaves the card as it was, and the next sync of that close — or the
 * next close of that position — reads it again. Nothing here is money, so nothing here is worth refusing a sync over.
 */
export interface ExcursionPassDeps {
  readonly db: Db
  readonly bars: BarsSource
  /** For a trade opened before the deals in hand begin: one read back to its entry. Absent, such a trade stays blank. */
  readonly terminal?: Pick<TerminalSource, 'readHistory'>
  readonly report?: (cause: unknown) => void
}

export interface ExcursionPassInput {
  readonly account: Pick<Account, 'id' | 'mt5_account_number'>
  /** The login the deals were read from: the pass writes only onto the account bound to it. */
  readonly login: number
  readonly deals: readonly Deal[]
  /** The closing deals this pass is about — the synced day's, the written results', or today's. */
  readonly closings: readonly Deal[]
  readonly now: Date
  readonly signal?: AbortSignal
}

/** Seconds read before the entry and after the last deal in hand, so neither bound sits on a deal's own stamp. */
const MARGIN_SECONDS = 60

/** How many cards were filled. */
export async function fillClosedExcursions(deps: ExcursionPassDeps, input: ExcursionPassInput): Promise<number> {
  try {
    return await pass(deps, input)
  } catch (cause: unknown) {
    if (input.signal?.aborted === true) return 0
    ;(deps.report ?? console.error)(cause)
    return 0
  }
}

async function pass(deps: ExcursionPassDeps, { account, login, deals, closings, now, signal }: ExcursionPassInput): Promise<number> {
  if (account.mt5_account_number !== login) return 0
  const positions = new Set(closings.filter((deal) => sideOfDeal(deal.entry) === 'closing').map((deal) => deal.position_id))
  if (positions.size === 0) return 0

  const openings = deals.filter((deal) => positions.has(deal.position_id) && sideOfDeal(deal.entry) === 'opening').map((deal) => deal.ticket)
  const trades = listBlankTradesOfPositions(deps.db, account.id, openings, [...positions].map((id) => `POSITION:${String(id)}`))
  if (trades.length === 0) return 0

  const inHand = await withOlderOpenings(deps, login, deals, trades.filter((card) => !openings.includes(card.mt5_ticket ?? '')).map((card) => card.mt5_broker_time), signal)
  const outcomes = await readExcursions(deps.bars, { trades, deals: inHand, instruments: listInstruments(deps.db, account.id) }, signal)
  // A reading that threw is that trade's alone, and is said: the others are still filled.
  for (const outcome of outcomes) if (outcome.facts === null && outcome.reason === 'reading-failed') (deps.report ?? console.error)(new Error(`excursion of ${outcome.card.mt5_ticket ?? outcome.card.id}: ${outcome.detail ?? ''}`))
  const fills: ExcursionFill[] = outcomes.flatMap((outcome) =>
    outcome.facts === null || outcome.card.mt5_ticket === null ? [] : [{ id: outcome.card.id, ticket: outcome.card.mt5_ticket, facts: outcome.facts }])
  return fills.length === 0 ? 0 : fillExcursions(deps.db, fills, nowIsoWithOffset(now), { by: 'sync' })
}

/**
 * The deals in hand, with those back to the oldest entry not among them — a position held from before the synced
 * day's window. One read, and only when there is such a trade; if it cannot be made, the deals are as they were and
 * the reading says `no-opening-deal`.
 */
async function withOlderOpenings(deps: ExcursionPassDeps, login: number, deals: readonly Deal[], entries: readonly (string | null)[], signal: AbortSignal | undefined): Promise<readonly Deal[]> {
  const stamps = entries.flatMap((stamp) => (stamp === null ? [] : [Date.parse(`${stamp}Z`) / 1000]))
  if (deps.terminal === undefined || stamps.length === 0 || deals.length === 0) return deals
  const from = Math.min(...stamps) - MARGIN_SECONDS
  const to = Math.max(...deals.map((deal) => deal.broker_time_unix)) + MARGIN_SECONDS
  const reading = await deps.terminal.readHistory(from, to, signal)
  if (reading.state !== 'present' || reading.snapshot.account.number !== login) return deals
  const known = new Set(deals.map((deal) => deal.ticket))
  return [...deals, ...reading.snapshot.deals.filter((deal) => !known.has(deal.ticket))]
}

/**
 * **The pass, for a caller that looks every few seconds** (the live guard's tick). The same closings under the same
 * `key` are read once: a trade whose bars cannot be had is asked about again when MetaTrader next changes, not on
 * every tick.
 */
export function createExcursionLook(deps: ExcursionPassDeps): (key: string, input: ExcursionPassInput) => Promise<number> {
  let looked: string | null = null
  return async (key, input) => {
    if (looked === key) return 0
    looked = key
    return fillClosedExcursions(deps, input)
  }
}
