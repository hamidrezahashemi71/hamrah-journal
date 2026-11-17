import { BROKER_TIME, LOGIN, linesOf, SYMBOL } from './protocol.ts'
import { matching, member, pairsOf } from './protocol-read.ts'

/**
 * **The EA's expiry report — `expiry-<login>.txt`** (EA 1.02, UX-10C, his Q2): how each symbol's pending order is
 * cancelled at its time, read by the EA from the terminal's own `SYMBOL_EXPIRATION_MODE` for the account it is on —
 * nothing assumed per broker. The dialog and the plan card say it in one line. Moved out of `protocol.ts` whole (the
 * ~250-line rule); the same `key=value` lines, `v=1` first and `end=1` last.
 *
 * **A file of its own, never a heartbeat key**: a journal before 1.02 reads a key it does not know as no heartbeat at
 * all, and would refuse every send beside EA 1.02.
 *
 *   SPECIFIED  the broker removes the order at that time — with everything of his closed
 *   DAY        the EA removes it at that time while MetaTrader is open; the broker at the trading day's end
 *   GTC        only the EA removes it
 */
export const EXPIRY_KINDS = ['SPECIFIED', 'DAY', 'GTC'] as const
export type ExpiryKind = (typeof EXPIRY_KINDS)[number]
/** The most symbols the EA lists, its chart's first — a symbol past them reads as not known, never as an error. */
export const MAX_EXPIRY_SYMBOLS = 64

export const expiryFileOf = (login: number): string => `expiry-${String(login)}.txt`

export interface ExpiryModes {
  readonly login: number
  readonly modes: ReadonlyMap<string, ExpiryKind>
}

/** The report as the EA writes it — for the tests, so both sides share one shape. */
export function formatExpiryModes(expiry: ExpiryModes, atBroker: string): string {
  const modes = [...expiry.modes].map(([symbol, kind]) => `${symbol}:${kind}`).join(',')
  return linesOf([['login', String(expiry.login)], ['modes', modes], ['at_broker', atBroker]])
}

const EXPIRY_KEYS = new Set(['login', 'modes', 'at_broker'])

/**
 * **The report read back**, or null — `SYMBOL:KIND` pairs, comma-separated, each symbol once, at most
 * `MAX_EXPIRY_SYMBOLS`. Its age is the file's own time, read by the caller, as the heartbeat's is.
 */
export function parseExpiryModes(text: string): ExpiryModes | null {
  const pairs = pairsOf(text, EXPIRY_KEYS)
  if (pairs === null || matching(BROKER_TIME, pairs.get('at_broker')) === null) return null
  const login = matching(LOGIN, pairs.get('login'))
  const listed = pairs.get('modes')?.split(',') ?? []
  if (login === null || listed.length === 0 || listed.length > MAX_EXPIRY_SYMBOLS) return null
  const modes = new Map<string, ExpiryKind>()
  for (const entry of listed) {
    const at = entry.lastIndexOf(':')
    const symbol = matching(SYMBOL, entry.slice(0, Math.max(0, at)))
    const mode = member(EXPIRY_KINDS, entry.slice(at + 1))
    if (at <= 0 || symbol === null || mode === null || modes.has(symbol)) return null
    modes.set(symbol, mode)
  }
  return { login: Number(login), modes }
}
