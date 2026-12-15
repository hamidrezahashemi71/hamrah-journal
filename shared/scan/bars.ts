import { brokerStampIso } from '../broker-clock.ts'
import { isMarketClosedDay } from '../market-closed.ts'

/**
 * **The market snapshot's M1 window, pure** (SCAN-1, D-1193; the plan's §4.3). Bars are the module's own type — never the
 * `signals` module's (C13) — and every rule here is a function of its arguments: no clock is read, nothing is fetched.
 *
 * A bar's `time` is the broker's wall clock of its opening minute, as seconds read as UTC (MetaTrader's own convention,
 * `brokerStampIso`); its prices are integers at the symbol's scale.
 */
export interface ScanBar {
  readonly time: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
}

export const MINUTE_S = 60
const DAY_S = 86_400
/** A gap longer than this between two bars of one broker day means the read missed bars: nothing merged, a full read next. */
export const JUMP_S = 3 * MINUTE_S

/** The broker day of a broker time. */
export function brokerDayOf(time: number): string {
  return brokerStampIso(time).slice(0, 10)
}

/** 00:00 of a broker day, as a broker time. */
function dayStartOf(day: string): number {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  return Date.UTC(year, month - 1, date) / 1000
}

/**
 * **The window's first minute**: 00:00 of the previous market day — the broker day before `brokerDay` that is not a
 * Saturday or a Sunday, so Monday's is Friday. (A weekday holiday leaves that day thin: said, not handled.)
 */
export function windowStartOf(brokerDay: string): number {
  let start = dayStartOf(brokerDay) - DAY_S
  while (isMarketClosedDay(brokerDayOf(start))) start -= DAY_S
  return start
}

/**
 * **The closed bars of one read** — never its last bar, whatever its time: nothing in an answer says the last minute is
 * final (the broker may still be adding to it, or the read was taken at the minute's very edge — R4), and never a bar whose
 * minute had not ended by `brokerNow`. Ascending, one per minute.
 */
export function closedOf(read: readonly ScanBar[], brokerNow: number): ScanBar[] {
  return read.slice(0, -1).filter((bar) => bar.time + MINUTE_S <= brokerNow)
}

/** **The minute now forming**: the read's last bar — on a weekend, Friday's last stays here, never in the file. */
export function formingOf(read: readonly ScanBar[]): ScanBar | null {
  return read.at(-1) ?? null
}

const sameBar = (one: ScanBar, other: ScanBar): boolean =>
  one.time === other.time && one.open === other.open && one.high === other.high && one.low === other.low && one.close === other.close

/** Why a small read could not be merged into the held window: the next look reads it all again. */
export type MoveReason = 'NO_OVERLAP' | 'DIFFERS' | 'HELD_MISSING' | 'READ_MISSING' | 'JUMP'

export type Merged = { readonly state: 'merged'; readonly bars: readonly ScanBar[] } | { readonly state: 'moved'; readonly reason: MoveReason }

/**
 * **A small read's closed bars into the held window**, compared both ways by minute over the overlap — from the read's
 * first minute to the held window's last closed one: a bar that differs, a held minute the read lacks, or a read minute
 * the window lacks is "moved". So is a gap of more than three minutes, inside one broker day, between the held window's
 * last bar and what follows it. Moved merges nothing. Bars before `windowStart` are dropped.
 */
export function mergeWindow(held: readonly ScanBar[], read: readonly ScanBar[], windowStart: number): Merged {
  const last = held.at(-1)
  const first = read[0]
  if (last === undefined || first === undefined || first.time > last.time) return { state: 'moved', reason: 'NO_OVERLAP' }
  const readByTime = new Map(read.map((bar) => [bar.time, bar]))
  const heldByTime = new Map(held.map((bar) => [bar.time, bar]))
  for (const bar of held.filter((one) => one.time >= first.time)) {
    const other = readByTime.get(bar.time)
    if (other === undefined) return { state: 'moved', reason: 'HELD_MISSING' }
    if (!sameBar(bar, other)) return { state: 'moved', reason: 'DIFFERS' }
  }
  for (const bar of read.filter((one) => one.time <= last.time)) if (!heldByTime.has(bar.time)) return { state: 'moved', reason: 'READ_MISSING' }
  const added = read.filter((bar) => bar.time > last.time)
  let previous = last
  for (const bar of added) {
    if (bar.time - previous.time > JUMP_S && brokerDayOf(bar.time) === brokerDayOf(previous.time)) return { state: 'moved', reason: 'JUMP' }
    previous = bar
  }
  return { state: 'merged', bars: [...held, ...added].filter((bar) => bar.time >= windowStart) }
}

/** One full read's closed bars, and when it came back (ms). */
export interface FullRead {
  readonly atMs: number
  readonly closed: readonly ScanBar[]
}

export const SETTLE_MIN_MS = 60_000
export const SETTLE_MAX_MS = 120_000

/**
 * **Whether a second full read settles the first** (D-878's rule): taken 60 to 119 seconds after it, and equal to it over
 * the FIRST read's closed range — every minute of it present in both and the same, and no minute in that range that only
 * one holds. What the second read adds after that range is the market moving on, never a difference.
 */
export function settledOf(first: FullRead, second: FullRead): boolean {
  const gap = second.atMs - first.atMs
  if (gap < SETTLE_MIN_MS || gap >= SETTLE_MAX_MS) return false
  return sameOverRange(first.closed, second.closed)
}

/**
 * **Whether `later` holds `earlier` unchanged over `earlier`'s range** — every minute of it present in both and the same,
 * and no minute in that range that only one holds; what `later` adds outside it is not compared. False for an empty
 * `earlier`: nothing was seen to agree with.
 */
export function sameOverRange(earlier: readonly ScanBar[], later: readonly ScanBar[]): boolean {
  const from = earlier[0]
  const to = earlier.at(-1)
  if (from === undefined || to === undefined) return false
  const inRange = later.filter((bar) => bar.time >= from.time && bar.time <= to.time)
  return inRange.length === earlier.length && inRange.every((bar, index) => {
    const other = earlier[index]
    return other !== undefined && sameBar(bar, other)
  })
}

/** What a quote says of whose it is and at what scale (`BrokerQuote`'s fields). */
export interface QuoteMark {
  readonly account_login: number
  readonly server: string
  readonly price_scale: number
}

export type Bracket = { readonly ok: true } | { readonly ok: false; readonly reason: 'OTHER_LOGIN' | 'SCALE' }

/**
 * **Whose bars a read was** — every bars read is bracketed by two quotes, A before and B after: accepted only when A and B
 * name the same login and server, the login is the one watched, and the two quotes and the bars' answer are at the
 * instrument's scale. Anything else is `UNREAD`, nothing merged.
 */
export function bracketed(before: QuoteMark, after: QuoteMark, watchedLogin: number, barsScale: number, instrumentScale: number): Bracket {
  if (before.account_login !== watchedLogin || after.account_login !== watchedLogin || before.server !== after.server) return { ok: false, reason: 'OTHER_LOGIN' }
  if (before.price_scale !== instrumentScale || after.price_scale !== instrumentScale || barsScale !== instrumentScale) return { ok: false, reason: 'SCALE' }
  return { ok: true }
}
