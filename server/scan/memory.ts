import { BARS_FILE, STATE_FILE } from '../../shared/scan/schema.ts'
import type { Db } from '../db/connection.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import type { QuoteSource } from '../terminal/quote-source.ts'
import type { ScanWindow } from './window.ts'

/**
 * **What the snapshot's writer keeps between looks, and what one look is handed** (SCAN-1 commit 4, D-1194) — in memory
 * only: a restart begins again from the folder (its not-ENDED files, read by their header) and reads the bars whole.
 */
export interface StateEntry {
  readonly login: number
  readonly symbol: string
  /** The broker day the file was last written for (its own `clock.broker_day`); null when the file does not say. */
  readonly brokerDay: string | null
}

export interface LookMemory {
  /** Each (login, symbol)'s M1 window, by its state file's name. */
  readonly windows: Map<string, ScanWindow>
  /** Each `login|symbol`'s minute last looked at — one look a minute for each file (§3.1; D-1224). */
  readonly minutes: Map<string, number>
  /** Each login's last list of symbols and its minute: with every one looked at, a later tick of the minute reads nothing. */
  readonly looked: Map<number, { readonly minute: number; readonly symbols: readonly string[] }>
  /** Each login's last good read by the guard: `connection.last_read_at` while it is not connected. */
  readonly lastReadAt: Map<number, number>
  /** The symbols of each login's open positions as last read: what a look while MetaTrader is away takes them to be. */
  readonly held: Map<number, readonly string[]>
  /** Each account's symbol of the day, pinned at its first look of the day so a file never changes its name mid-day. */
  readonly symbols: Map<string, { readonly day: string; readonly symbol: string }>
  /** The state files this run knows hold something other than ENDED — each is ended once, and only these are. */
  readonly notEnded: Map<string, StateEntry>
}

export function freshMemory(): LookMemory {
  return { windows: new Map(), minutes: new Map(), looked: new Map(), lastReadAt: new Map(), held: new Map(), symbols: new Map(), notEnded: new Map() }
}

/** One look's reach: the journal, the two MetaTrader reads, the judged folder, and the moment the look began. */
export interface ScanIo {
  readonly db: Db
  readonly quotes: QuoteSource
  readonly bars: OhlcBarsSource
  readonly calendar: CalendarSource
  readonly clock: () => number
  /** A line for the server's log — a file's name and a reason, never a figure. Said once a run. */
  readonly log: (line: string) => void
  readonly memory: LookMemory
  /** The folder as judged at the look's start (H7) — the one his consent is compared with. */
  readonly folder: string
  /** The folder, made when it is not there yet and judged again (H7) — asked before the look's first write. */
  readonly ready: () => Promise<string>
  readonly nowMs: number
}

/** His offset from UTC at an instant, in minutes (Tehran +210) — never `-0`. */
export function localOffsetAt(ms: number): number {
  const offset = -new Date(ms).getTimezoneOffset()
  return offset === 0 ? 0 : offset
}

/** The two files of a login and a symbol — null when the symbol cannot be a name of the folder (§4.1). */
export function namesOf(login: number, symbol: string): { readonly state: string; readonly bars: string } | null {
  const state = `state_${String(login)}_${symbol}.json`
  const bars = `bars_${String(login)}_${symbol}.csv`
  return STATE_FILE.test(state) && BARS_FILE.test(bars) ? { state, bars } : null
}

const STATE_NAME = /^state_([1-9]\d{0,17})_([A-Z0-9._]{1,32})\.json$/

/** The login and symbol a state file's name says — null for a name that is not one. */
export function entryOfName(name: string): Omit<StateEntry, 'brokerDay'> | null {
  const match = STATE_NAME.exec(name)
  const login = Number(match?.[1])
  const symbol = match?.[2]
  return symbol === undefined || !Number.isSafeInteger(login) ? null : { login, symbol }
}
