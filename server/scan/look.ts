import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { BrokerQuote } from '../../shared/quote.ts'
import { barsCsv } from '../../shared/scan/bars-csv.ts'
import { bracketed, type ScanBar } from '../../shared/scan/bars.ts'
import type { BarsFacts, JournalFacts, LiveFacts } from '../../shared/scan/facts.ts'
import { formatDoc } from '../../shared/scan/format-doc.ts'
import { FORMAT_FILE, type CONNECTION_STATES, type NOT_CONNECTED_REASONS, type UNREAD_REASONS } from '../../shared/scan/schema.ts'
import { liveState, notConnectedState, stateJson } from '../../shared/scan/state.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { dayEdgeOf } from '../http/account-broker-day.ts'
import type { LastSnapshot } from '../live/last-positions.ts'
import type { OhlcBarsReading } from '../terminal/bars-source.ts'
import type { QuoteReading } from '../terminal/quote-source.ts'
import { scanEnabledFor, writableAccount } from './enabled.ts'
import { ALWAYS, plainFileExists, readCapped, writeWhole } from './files.ts'
import { localOffsetAt, namesOf, type ScanIo } from './memory.ts'
import { lookClockOf, positionsOf, readJournalParts, scaleOf, symbolOfDay, type DaySpot } from './read.ts'
import { applyRead, diskDiffers, freshWindow, notWatched, planRead, refused, waitsToSettle, written, type LookAt, type ReadAnswer, type ScanWindow } from './window.ts'

/**
 * **One login's look: read, compose, write** (SCAN-1 commit 4, D-1194; the plan's §3.1, §4) — once a minute: the clock by
 * ONE `dayEdgeOf` (none read yet: no file — his ruling of 2026-12-15 12:45), the day's symbol, then — connected — quote A,
 * the bars, quote B, bracketed (same login and server, the instrument's scale) and merged; the facts composed and parsed
 * against the contract BEFORE a byte is written; the switch asked again right before the bars' rename and again right
 * before the state's (`writeWhole`'s `mayRename`); bars before state, so the state never names rows the disk lacks;
 * FORMAT.md when missing or different. A look that loses its switch writes nothing more — the end of the look ends its file.
 */
export type Watching = Extract<GuardStatus, { readonly state: 'watching' }>

export type Target =
  | { readonly mode: 'live'; readonly accountId: string; readonly login: number; readonly status: Watching; readonly live: LastSnapshot }
  | {
      readonly mode: 'not-connected'; readonly accountId: string; readonly login: number
      readonly reason: (typeof NOT_CONNECTED_REASONS)[number]; readonly connection: (typeof CONNECTION_STATES)[number]
    }

type UnreadReason = (typeof UNREAD_REASONS)[number]

interface MarketRead {
  readonly window: ScanWindow
  readonly forming: ScanBar | null
  readonly unread: UnreadReason | null
  readonly quote: LiveFacts['quote']
}

export async function writeTarget(io: ScanIo, target: Target): Promise<void> {
  const { db, memory, nowMs } = io
  // Whole minutes on both clocks: the broker's offset is whole minutes, so its minute turns with this one.
  const minute = Math.floor(nowMs / 60_000)
  if (memory.minutes.get(target.login) === minute) return
  const account = writableAccount(db, target.accountId, target.login)
  if (account === null || !scanEnabledFor(db, account.id, io.folder)) return
  const edge = dayEdgeOf(db, account, new Date(nowMs))
  if (edge === null || edge.clock.zone !== 'broker') return // no file until the login's broker offset has been read once
  const offsetMinutes = edge.clock.offset_minutes
  const symbol = daySymbol(io, account, edge.day)
  const names = symbol === null ? null : namesOf(target.login, symbol)
  if (symbol === null || names === null) return io.log(`scan: state_${String(target.login)} — no symbol of the day a file can be named by`)
  const priceScale = scaleOf(db, account.id, symbol)
  if (priceScale === null) return io.log(`scan: ${names.state} — the account defines no instrument for its symbol`)
  let window = memory.windows.get(names.state) ?? freshWindow(edge.day, plainFileExists(io.folder, names.bars) ? null : [])
  if (target.mode === 'live' && waitsToSettle(window, nowMs)) return // the pair's second waits for its 60 s: a later tick
  memory.minutes.set(target.login, minute)
  const at: LookAt = { nowMs, brokerNow: Math.floor(nowMs / 1000) + offsetMinutes * 60, brokerDay: edge.day }
  const market = target.mode === 'live' ? await readMarket(io, window, at, target.login, symbol, priceScale) : null
  window = market?.window ?? notWatched(window)
  memory.windows.set(names.state, window)

  const spot: DaySpot = { account, edge, offsetMinutes, symbol: { name: symbol, priceScale }, nowMs }
  const parts = readJournalParts(db, io.calendar, spot)
  const clock = lookClockOf(edge, offsetMinutes, localOffsetAt(nowMs))
  const textOf = (held: ScanWindow): string | null => {
    if (held.onDisk === null) return null // a file of an earlier run, not yet rewritten: its rows are not known
    const unread = market?.unread ?? null
    const bars: BarsFacts = { file: names.bars, onDisk: held.onDisk, state: unread === null ? held.state : 'UNREAD', unreadReason: unread, writeRefused: held.writeRefused, readAtMs: held.readAtMs }
    const writtenAtMs = io.clock()
    if (target.mode === 'not-connected') {
      const connection = { state: target.connection, lastReadAtMs: memory.lastReadAt.get(target.login) ?? null }
      return stateJson(notConnectedState({ writtenAtMs, clock, connection, symbol: spot.symbol, bars, ...parts, reason: target.reason }))
    }
    const journal: JournalFacts = { writtenAtMs, clock, connection: { state: 'WATCHING', lastReadAtMs: target.live.atMs }, symbol: spot.symbol, bars, ...parts }
    return stateJson(liveState({ ...journal, ...liveParts(io, account, target), quote: market?.quote ?? null, forming: market?.forming ?? null }))
  }

  // Rewritten only on a connected look: while MetaTrader is away the file on disk stands as it is (§5).
  const rewrite = target.mode === 'live' && diskDiffers(window) && window.held.length > 0
  // Composed — and parsed against the contract — before a byte is written: a figure it refuses writes nothing at all.
  let text = textOf(rewrite ? written(window) : window)
  if (text === null) return io.log(`scan: ${names.state} — not written until ${names.bars} is rewritten`)
  const stillOn = (): boolean => writableAccount(db, account.id, target.login) !== null && scanEnabledFor(db, account.id, io.folder)
  if (rewrite) {
    const result = await writeWhole(await io.ready(), names.bars, barsCsv(window.held, priceScale), stillOn)
    if (result === 'withheld') return
    window = result === 'written' ? written(window) : refused(window)
    memory.windows.set(names.state, window)
    if (result === 'refused') {
      io.log(`scan: ${names.bars} — its rename was refused; the old file stands`)
      text = textOf(window)
      if (text === null) return
    }
  }
  const folder = await io.ready() // judged again before each write (H7)
  const result = await writeWhole(folder, names.state, text, stillOn)
  if (result === 'refused') io.log(`scan: ${names.state} — its rename was refused; the old file stands`)
  if (result !== 'written') return
  memory.notEnded.set(names.state, { login: target.login, symbol })
  await keepFormat(folder)
}

/** The day's symbol, pinned at the account's first look of the day. */
function daySymbol(io: ScanIo, account: Account, day: string): string | null {
  const pinned = io.memory.symbols.get(account.id)
  if (pinned?.day === day) return pinned.symbol
  const symbol = symbolOfDay(io.db, account, day)
  if (symbol !== null) io.memory.symbols.set(account.id, { day, symbol })
  return symbol
}

/** What only MetaTrader says now: the account and the positions as the guard's own `/live` read them, the risk as it judged. */
function liveParts(io: ScanIo, account: Account, { status, live }: Extract<Target, { readonly mode: 'live' }>): Pick<LiveFacts, 'account' | 'risk' | 'positions'> {
  const read = live.snapshot.account
  return {
    account: { login: read.number, currency: read.currency, type: account.account_type, balanceMinor: read.balance_minor, equityMinor: read.equity_minor, readAtMs: live.atMs },
    risk: {
      readAtMs: Date.parse(status.at), budget: status.budget, dayPnlMinor: status.day_pnl_minor, balanceAtDayStartMinor: status.balance_at_day_start_minor,
      trades: status.trades, prop: status.prop_drawdown ?? null, unavailable: status.unavailable,
    },
    positions: positionsOf(io.db, account.id, live.snapshot.positions),
  }
}

/** Quote A, the bars, quote B — each read once, in that order; anything but one login's whole answer merges nothing. */
async function readMarket(io: ScanIo, window: ScanWindow, at: LookAt, login: number, symbol: string, priceScale: number): Promise<MarketRead> {
  const plan = planRead(window, at)
  const before = await io.quotes.readQuote(symbol)
  if (before.state !== 'present') return { ...applyRead(window, plan, { ok: false }, at), unread: 'NO_ANSWER', quote: null }
  const reading = await io.bars.readOhlcBars(symbol, plan.from, plan.to)
  const barsAtMs = io.clock()
  const after = await io.quotes.readQuote(symbol)
  const unread = unreadOf(before.quote, reading, after, login, priceScale)
  const answer: ReadAnswer = unread === null && reading.state === 'present' ? { ok: true, bars: reading.snapshot.bars.map(scanBarOf), atMs: barsAtMs } : { ok: false }
  const quote = after.state === 'present' ? quoteFacts(after.quote, login, priceScale, io.clock()) : null
  return { ...applyRead(window, plan, answer, at), unread, quote }
}

function unreadOf(before: BrokerQuote, reading: OhlcBarsReading, after: QuoteReading, login: number, priceScale: number): UnreadReason | null {
  if (reading.state !== 'present') return reading.state === 'absent' && reading.reason === 'old_connector' ? 'OLD_CONNECTOR' : 'NO_ANSWER'
  if (after.state !== 'present') return 'NO_ANSWER'
  const bracket = bracketed(before, after.quote, login, reading.snapshot.price_scale, priceScale)
  return bracket.ok ? null : bracket.reason
}

const scanBarOf = (bar: { time: number; open_scaled: number; high_scaled: number; low_scaled: number; close_scaled: number }): ScanBar =>
  ({ time: bar.time, open: bar.open_scaled, high: bar.high_scaled, low: bar.low_scaled, close: bar.close_scaled })

/** Quote B, when it is this login's, at the instrument's scale, with both sides. */
function quoteFacts(quote: BrokerQuote, login: number, priceScale: number, readAtMs: number): LiveFacts['quote'] {
  if (quote.account_login !== login || quote.price_scale !== priceScale || quote.bid_scaled === null || quote.ask_scaled === null) return null
  return { bidScaled: quote.bid_scaled, askScaled: quote.ask_scaled, tickBrokerTime: quote.quote_time, readAtMs }
}

/** FORMAT.md beside the files: written when it is missing or its bytes differ from this build's. */
async function keepFormat(folder: string): Promise<void> {
  const text = formatDoc()
  const have = await readCapped(folder, FORMAT_FILE)
  if (have === null || !have.equals(Buffer.from(text, 'utf8'))) await writeWhole(folder, FORMAT_FILE, text, ALWAYS)
}
