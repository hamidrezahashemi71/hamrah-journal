import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { BrokerQuote } from '../../shared/quote.ts'
import { barsCsv } from '../../shared/scan/bars-csv.ts'
import { bracketed, type ScanBar } from '../../shared/scan/bars.ts'
import type { BarsFacts, JournalFacts, LiveFacts } from '../../shared/scan/facts.ts'
import { formatDoc } from '../../shared/scan/format-doc.ts'
import { FORMAT_FILE, type CONNECTION_STATES, type NOT_CONNECTED_REASONS, type UNREAD_REASONS } from '../../shared/scan/schema.ts'
import { liveState, notConnectedState, stateJson } from '../../shared/scan/state.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { DayEdge } from '../../shared/day-pause/rule.ts'
import { dayEdgeOf } from '../http/account-broker-day.ts'
import type { LastSnapshot } from '../live/last-positions.ts'
import type { OhlcBarsReading } from '../terminal/bars-source.ts'
import type { QuoteReading } from '../terminal/quote-source.ts'
import type { LookDay } from './ended.ts'
import { scanEnabledFor, writableAccount } from './enabled.ts'
import { ALWAYS, plainFileExists, readCapped, writeWhole } from './files.ts'
import { localOffsetAt, namesOf, type ScanIo } from './memory.ts'
import { lookClockOf, positionsOf, readJournalParts, scaleOf, type DaySpot } from './read.ts'
import { symbolsOfLook } from './symbols.ts'
import { applyRead, diskDiffers, freshWindow, notWatched, planRead, refused, waitsToSettle, written, type LookAt, type ReadAnswer, type ScanWindow } from './window.ts'

/**
 * **One login's look: read, compose, write** (SCAN-1 commit 4, D-1194; the plan's §3.1, §4) — once a minute: the clock by
 * ONE `dayEdgeOf` (none read yet: no file — his ruling of 2026-12-15 12:45), then a file pair for each symbol of the look
 * (`symbolsOfLook`, D-1224), one after another, the day's own first. For each — connected — quote A,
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

/**
 * Writes the login's files and says which day and symbols they were for — null when this tick looked at nothing, or
 * cannot know every symbol. A symbol's failure goes to `report` and the next symbol is still written.
 */
export async function writeTarget(io: ScanIo, target: Target, report: (cause: unknown) => void): Promise<LookDay | null> {
  const { db, memory, nowMs } = io
  // Whole minutes on both clocks: the broker's offset is whole minutes, so its minute turns with this one.
  const minute = Math.floor(nowMs / 60_000)
  const due = (symbol: string): boolean => memory.minutes.get(`${String(target.login)}|${symbol}`) !== minute
  const last = memory.looked.get(target.login)
  if (last?.minute === minute && !last.symbols.some(due)) return null
  const account = writableAccount(db, target.accountId, target.login)
  if (account === null || !scanEnabledFor(db, account.id, io.folder)) return null
  const edge = dayEdgeOf(db, account, new Date(nowMs))
  if (edge === null || edge.clock.zone !== 'broker') return null // no file until the login's broker offset has been read once
  if (target.mode === 'live') memory.held.set(target.login, target.live.snapshot.positions.map((position) => position.symbol))
  const held = memory.held.get(target.login)
  const symbols = symbolsOfLook(io, account, target.login, edge.day, held ?? [])
  if (symbols.length === 0) io.log(`scan: state_${String(target.login)} — no symbol of the day a file can be named by`)
  memory.looked.set(target.login, { minute, symbols })
  let wrote = false
  for (const symbol of symbols.filter(due)) {
    try {
      if (await writeSymbol(io, target, { account, edge, offsetMinutes: edge.clock.offset_minutes, minute, symbol })) wrote = true
    } catch (cause: unknown) {
      report(cause)
    }
  }
  if (wrote) await keepFormat(await io.ready())
  // With no position read yet this run, a symbol held overnight is not known: no file's day is judged over (D-1226).
  return held === undefined ? null : { day: edge.day, symbols }
}

interface SymbolLook {
  readonly account: Account
  readonly edge: DayEdge
  readonly offsetMinutes: number
  readonly minute: number
  readonly symbol: string
}

/** One symbol's pair: true once its state file was written. */
async function writeSymbol(io: ScanIo, target: Target, { account, edge, offsetMinutes, minute, symbol }: SymbolLook): Promise<boolean> {
  const { db, memory, nowMs } = io
  const stillOn = (): boolean => writableAccount(db, account.id, target.login) !== null && scanEnabledFor(db, account.id, io.folder)
  if (!stillOn()) return false // lost while an earlier symbol was read: MetaTrader is not asked again
  const looked = (): void => void memory.minutes.set(`${String(target.login)}|${symbol}`, minute)
  const skip = (why: string): false => {
    looked()
    io.log(why)
    return false
  }
  const names = namesOf(target.login, symbol)
  if (names === null) return skip(`scan: state_${String(target.login)} — a symbol of the day that no file can be named by`)
  const priceScale = scaleOf(db, account.id, symbol)
  if (priceScale === null) return skip(`scan: ${names.state} — the account defines no instrument for its symbol`)
  let window = memory.windows.get(names.state) ?? freshWindow(edge.day, plainFileExists(io.folder, names.bars) ? null : [])
  if (target.mode === 'live' && waitsToSettle(window, nowMs)) return false // the pair's second waits for its 60 s: a later tick
  looked()
  // The moment THIS symbol is read, not the look's start: an earlier symbol's slow reads may have crossed a minute.
  const readingMs = io.clock()
  const at: LookAt = { nowMs: readingMs, brokerNow: Math.floor(readingMs / 1000) + offsetMinutes * 60, brokerDay: edge.day }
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
    return stateJson(liveState({ ...journal, ...liveParts(io, account, symbol, target), quote: market?.quote ?? null, forming: market?.forming ?? null }))
  }

  // Rewritten only on a connected look: while MetaTrader is away the file on disk stands as it is (§5).
  const rewrite = target.mode === 'live' && diskDiffers(window) && window.held.length > 0
  // Composed — and parsed against the contract — before a byte is written: a figure it refuses writes nothing at all.
  let text = textOf(rewrite ? written(window) : window)
  if (text === null) return skip(`scan: ${names.state} — not written until ${names.bars} is rewritten`)
  if (rewrite) {
    const result = await writeWhole(await io.ready(), names.bars, barsCsv(window.held, priceScale), stillOn)
    if (result === 'withheld') return false
    window = result === 'written' ? written(window) : refused(window)
    memory.windows.set(names.state, window)
    if (result === 'refused') {
      io.log(`scan: ${names.bars} — its rename was refused; the old file stands`)
      text = textOf(window)
      if (text === null) return false
    }
  }
  // The folder is judged again before each write (H7).
  const result = await writeWhole(await io.ready(), names.state, text, stillOn)
  if (result === 'refused') io.log(`scan: ${names.state} — its rename was refused; the old file stands`)
  if (result !== 'written') return false
  memory.notEnded.set(names.state, { login: target.login, symbol, brokerDay: edge.day })
  return true
}

/** What only MetaTrader says now: the account and the positions as the guard's own `/live` read them, the risk as it judged. */
function liveParts(io: ScanIo, account: Account, symbol: string, { status, live }: Extract<Target, { readonly mode: 'live' }>): Pick<LiveFacts, 'account' | 'risk' | 'positions'> {
  const read = live.snapshot.account
  return {
    account: { login: read.number, currency: read.currency, type: account.account_type, balanceMinor: read.balance_minor, equityMinor: read.equity_minor, readAtMs: live.atMs },
    risk: {
      readAtMs: Date.parse(status.at), budget: status.budget, dayPnlMinor: status.day_pnl_minor, balanceAtDayStartMinor: status.balance_at_day_start_minor,
      trades: status.trades, prop: status.prop_drawdown ?? null, unavailable: status.unavailable, sizeCeiling: sizeCeilingOf(status, symbol),
    },
    positions: positionsOf(io.db, account.id, live.snapshot.positions),
  }
}

/** The guard's own ceiling for the file's symbol (SIZE-CEIL-1, D-1258). A day not read, or with a close on no card, has no count of losses. */
function sizeCeilingOf({ ceilings }: Watching, symbol: string): LiveFacts['risk']['sizeCeiling'] {
  const one = ceilings?.symbols.find((ceiling) => ceiling.symbol === symbol)
  if (ceilings === undefined || one === undefined) return null
  return { ...one, dayLosses: one.unknown === 'NO_READ' || ceilings.closes_without_card > 0 ? null : ceilings.day_losses.length }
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
