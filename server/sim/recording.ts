import { z } from 'zod'

import { BrokerQuoteSchema } from '../../shared/quote.ts'
import { DealsSnapshotSchema } from '../../shared/schemas/deal.ts'
import { BrokerSpecSchema } from '../../shared/schemas/instrument-spec.ts'
import { LiveSnapshotSchema } from '../../shared/schemas/live.ts'
import { recorderEvents } from '../../shared/stops/recorder-file.ts'
import { RecorderAnswerSchema } from '../terminal/stop-files.ts'
import { TerminalSnapshotSchema } from '../../shared/schemas/terminal.ts'

/**
 * **One recorded exchange with the real connector, and what may differ when it is replayed** (SIM-0, HAMRAH_SIM_SPEC.md
 * §2, §7). A recording is JSON lines, one exchange each, written by `server/dev/sim-record-day.ts` and read by
 * `replay-contract.test.ts`; the format is the contract's evidence, so it is held strictly here and nowhere else.
 *
 * `body` is the connector's response text verbatim. `clock_unix` is the simulated clock that response belongs to — the
 * broker-clock second it arrived (SIM-K1, SIM-K4) — and null until the broker's offset was measured: such an exchange is
 * recorded, so nothing is silently dropped, but a recording holding one is not a fixture.
 */
export const ExchangeSchema = z.strictObject({
  v: z.literal(1),
  seq: z.int().nonnegative(),
  path: z.string().startsWith('/'),
  /** `''`, or `?…` exactly as sent. */
  query: z.string().refine((query) => query === '' || query.startsWith('?'), 'a query is empty or starts with ?'),
  status: z.int().min(100).max(599),
  body: z.string(),
  sent_host_ms: z.int().positive(),
  received_host_ms: z.int().positive(),
  clock_unix: z.int().positive().nullable(),
})
export type Exchange = z.infer<typeof ExchangeSchema>

export function readRecording(text: string): Exchange[] {
  return text.split('\n').filter((line) => line.trim() !== '').map((line, index) => {
    const parsed = ExchangeSchema.safeParse(JSON.parse(line))
    if (!parsed.success) throw new Error(`recording line ${String(index + 1)} is not an exchange: ${parsed.error.message}`)
    return parsed.data
  })
}

export const writeRecording = (exchanges: readonly Exchange[]): string =>
  exchanges.map((exchange) => `${JSON.stringify(exchange)}\n`).join('')

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function zeroHostMs(sample: unknown): void {
  if (isRecord(sample) && 'host_unix_ms' in sample) sample.host_unix_ms = 0
}

/**
 * **The body as a JSON value with SIM-C10's volatile fields, and only those, set to 0**: the clock samples' host instant
 * (`/deals` — real UTC, the moment of the read) and the terminal's build (`/snapshot`). Two answers are the same answer
 * when their statuses match and these values are equal; byte formatting is not contract.
 */
export function normalised(path: string, body: string): unknown {
  const value: unknown = JSON.parse(body)
  if (!isRecord(value)) return value
  if (path === '/deals' && isRecord(value.clock)) {
    const { samples, recheck } = value.clock
    if (Array.isArray(samples)) samples.forEach(zeroHostMs)
    zeroHostMs(recheck)
  }
  if (path === '/snapshot' && isRecord(value.terminal) && 'build' in value.terminal) value.terminal.build = 0
  return value
}

/** Who the recording is of: the facts a committed fixture may not carry (C2). The terminal's name often holds the brand. */
export interface BrokerIdentity {
  readonly login: number
  readonly server: string
  readonly company: string
  readonly terminal: string
}

export const SIM_IDENTITY: BrokerIdentity = { login: 10000001, server: 'SIM-Server', company: 'SIM Broker', terminal: 'SIM Terminal' }

export function identityOf(exchanges: readonly Exchange[]): BrokerIdentity {
  const snapshot = exchanges.find((exchange) => exchange.path === '/snapshot' && exchange.status === 200)
  if (snapshot === undefined) throw new Error('the recording has no /snapshot, so whose it is cannot be read')
  const { terminal, account } = TerminalSnapshotSchema.parse(JSON.parse(snapshot.body))
  return { login: account.number, server: account.server, company: account.company, terminal: terminal.name }
}

interface NamedAccount {
  readonly login: number
  readonly server?: string
  readonly company?: string
}

/** The recorder's own file name carries the login: `events-<login>-<YYYYMMDD>.csv`. */
const EVENTS_FILE = /^events-([0-9]+)-/

/**
 * Every account an answer names (SIM-C13), from every endpoint that names one; a part it does not carry is left out.
 * **A 200 that does not parse is a refusal, not a pass**: what cannot be read cannot be shown to be his one account.
 */
function accountsNamed(exchange: Exchange): NamedAccount[] {
  if (exchange.status !== 200) return []
  const value: unknown = JSON.parse(exchange.body)
  const read = <S extends z.ZodType>(schema: S): z.infer<S> => {
    const result = schema.safeParse(value)
    if (!result.success) throw new Error(`exchange ${String(exchange.seq)} (${exchange.path}) does not parse, so whose it is cannot be read`)
    return result.data
  }
  switch (exchange.path) {
    case '/snapshot': {
      const { account } = read(TerminalSnapshotSchema)
      return [{ login: account.number, server: account.server, company: account.company }]
    }
    case '/deals': {
      const { account } = read(DealsSnapshotSchema)
      return [{ login: account.number, server: account.server, company: account.company }]
    }
    case '/live':
      return [{ login: read(LiveSnapshotSchema).account.number }]
    case '/quote': {
      const quote = read(BrokerQuoteSchema)
      return [{ login: quote.account_login, server: quote.server }]
    }
    case '/symbol': {
      const spec = read(BrokerSpecSchema)
      return [{ login: spec.account_login, server: spec.server }]
    }
    case '/recorder-events':
      return read(RecorderAnswerSchema).files.flatMap((file) => [
        ...[EVENTS_FILE.exec(file.name)?.[1]].filter((login) => login !== undefined).map((login) => ({ login: Number(login) })),
        ...('text' in file ? recorderEvents(file.text).map((event) => ({ login: event.account })) : []),
      ])
    default:
      return []
  }
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** As the text appears inside a JSON string, escapes and all. */
const inJson = (text: string): string => JSON.stringify(text).slice(1, -1)

function replacements(from: BrokerIdentity, to: BrokerIdentity): [RegExp, string][] {
  // The longer name first: a company is often inside its server's name ('Alpari' in 'Alpari-MT5-Demo').
  const names = ([[from.server, to.server], [from.company, to.company], [from.terminal, to.terminal]] as const)
    .toSorted(([a], [b]) => b.length - a.length)
  return [
    // Digit-bounded, so a ticket or a price that merely contains the login's digits is left whole.
    [new RegExp(`(?<![0-9])${String(from.login)}(?![0-9])`, 'g'), String(to.login)],
    ...names.map(([name, by]): [RegExp, string] => [new RegExp(escapeRegExp(inJson(name)), 'g'), inJson(by)]),
  ]
}

/** Words that name no broker, so finding one is no leak — the placeholders' own words among them. */
const GENERIC_WORDS = new Set([
  'metatrader', 'terminal', 'server', 'broker', 'demo', 'live', 'real', 'trial', 'contest', 'markets', 'market', 'trading',
  'limited', 'group', 'global', 'capital', 'financial', 'investments', 'holdings',
])

/** The brand, as words: each of four letters or more in the server, company and terminal names, but the generic ones. */
const brandWords = (identity: BrokerIdentity): string[] => [...new Set(
  [identity.server, identity.company, identity.terminal].flatMap((name) => name.toLowerCase().split(/[^a-z0-9]+/)),
)].filter((word) => word.length >= 4 && /[a-z]/.test(word) && !GENERIC_WORDS.has(word))

/**
 * Every place `identity` still appears, `seq:field` each; empty when none does. Stricter than the replacing: the whole
 * names, **and each brand word of them in any case**, so a brand spelt another way ('FeneFX' in a terminal named
 * 'FENEFX MetaTrader 5') is caught rather than passed by the very patterns that missed it.
 */
export function identityLeaks(exchanges: readonly Exchange[], identity: BrokerIdentity): string[] {
  const patterns = [
    ...replacements(identity, SIM_IDENTITY).map(([pattern]) => new RegExp(pattern.source)),
    ...brandWords(identity).map((word) => new RegExp(escapeRegExp(word), 'i')),
  ]
  return exchanges.flatMap((exchange) => (['query', 'body'] as const)
    .filter((field) => patterns.some((pattern) => pattern.test(exchange[field])))
    .map((field) => `${String(exchange.seq)}:${field}`))
}

/**
 * **The committed copy of a recording** (SIM-C12): the broker login, server, company and terminal name replaced by
 * `SIM_IDENTITY` everywhere — bodies, queries, and the recorder's file names inside `/recorder-events`. Refuses one in
 * which an exchange has no clock, which names a second account (SIM-C13), or in which any of the identity survives.
 */
export function toFixture(exchanges: readonly Exchange[]): Exchange[] {
  const unclocked = exchanges.filter((exchange) => exchange.clock_unix === null)
  if (unclocked.length > 0) throw new Error(`${String(unclocked.length)} exchange(s) have no clock, so this is not a fixture`)
  const identity = identityOf(exchanges)
  const others = exchanges.filter((exchange) => accountsNamed(exchange).some((named) => named.login !== identity.login
    || (named.server !== undefined && named.server !== identity.server) || (named.company !== undefined && named.company !== identity.company)))
  if (others.length > 0) throw new Error(`exchange(s) ${others.map((one) => String(one.seq)).join(', ')} name another account than the first /snapshot`)
  const rules = replacements(identity, SIM_IDENTITY)
  const swap = (text: string): string => rules.reduce((current, [pattern, by]) => current.replace(pattern, by), text)
  const fixture = exchanges.map((exchange) => ({ ...exchange, query: swap(exchange.query), body: swap(exchange.body) }))
  const leaks = identityLeaks(fixture, identity)
  if (leaks.length > 0) throw new Error(`the broker identity survives anonymising at ${leaks.join(', ')}`)
  return fixture
}

/**
 * **One read, recorded**: a GET — the only method a recording makes, and the only one the connector answers — with the
 * journal's own `redirect: 'error'`, its answer kept verbatim. A connector that is not there throws; the caller says so.
 */
export async function readOnce(
  fetchImpl: typeof fetch,
  baseUrl: string,
  request: { readonly seq: number; readonly path: string; readonly query: string },
  hostNowMs: () => number,
): Promise<Exchange> {
  const sent = hostNowMs()
  const response = await fetchImpl(`${baseUrl.replace(/\/+$/, '')}${request.path}${request.query}`, {
    method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15_000),
  })
  const body = await response.text()
  return { v: 1, ...request, status: response.status, body, sent_host_ms: sent, received_host_ms: hostNowMs(), clock_unix: null }
}

/**
 * **What one answer proves about the broker's offset, as a floor in milliseconds** (HAMRAH_SIM_SPEC.md §7): a quote is
 * never ahead of the broker's clock, so `quote_time` (whole seconds, floored) less the host instant it was seen by is at
 * most the true offset. From a `/quote` (seen by the time it arrived) and from `/deals`' clock samples (each carries
 * its own host instant). Null for every other answer, and for one that does not parse.
 *
 * Not `brokerClockFrom`'s quarter-hour grid: that is right for placing a deal on a day, and ±60 s too coarse for "no
 * bar after now".
 */
export function offsetFloorMs(exchange: Exchange): number | null {
  if (exchange.status !== 200) return null
  const quote = exchange.path === '/quote' ? BrokerQuoteSchema.safeParse(JSON.parse(exchange.body)) : null
  if (quote?.success === true) return quote.data.quote_time * 1000 - exchange.received_host_ms
  const deals = exchange.path === '/deals' ? DealsSnapshotSchema.safeParse(JSON.parse(exchange.body)) : null
  if (deals?.success !== true) return null
  const samples = [...deals.data.clock.samples, ...(deals.data.clock.recheck === null ? [] : [deals.data.clock.recheck])]
  return samples.length === 0 ? null : Math.max(...samples.map((sample) => sample.quote_time * 1000 - sample.host_unix_ms))
}

/** The clock an answer belongs to: the broker-clock second it arrived in, rounded up — never before what it showed. */
export const clockOf = (receivedHostMs: number, offsetMs: number): number => Math.ceil((receivedHostMs + offsetMs) / 1000)
