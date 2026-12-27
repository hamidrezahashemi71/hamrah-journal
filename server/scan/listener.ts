import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { AppLanguage } from '../../shared/schemas/telegram-settings.ts'
import type { Db } from '../db/connection.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import type { GuardListener, GuardSeen } from '../live/guard-listener.ts'
import { listAllScanAccounts } from '../repository/scan-accounts.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import type { QuoteSource } from '../terminal/quote-source.ts'
import { endOthers, fillNotEnded, type LookDay } from './ended.ts'
import { judgeFolder, readyFolder, ScanFolderRefused } from './files.ts'
import { createInboxReader } from './inbox.ts'
import { writeTarget, type Target } from './look.ts'
import { freshMemory, type ScanIo } from './memory.ts'
import { notWatched } from './window.ts'

/**
 * **The market snapshot's writer, after the guard** (SCAN-1 commit 4, D-1194; the plan's §1.4, §3.1) — one of the guard
 * loop's listeners, with no timer of its own. Handed the status the guard's tick left and the guard's own last `/live`
 * answer, it STARTS its look and returns: the look's three small MetaTrader reads (quote, bars, quote) never stand in front
 * of the guard's next tick, and a look that fails is reported and waits for the next minute. One look at a time (`busy`).
 *
 * It returns at its first line when no account is on AND it knows no file still to end (MAJOR 1) — so turning the last
 * account off still ends its file. The guard off, or the simulator's journal: nothing (§6).
 */
export interface ScanListenerDeps {
  readonly db: Db
  readonly exportRoot: string
  /** Every journal data folder a snapshot is never written into: this journal's, the default's, the served ones. */
  readonly journalRoots: readonly string[]
  readonly quotes: QuoteSource
  readonly bars: OhlcBarsSource
  readonly calendar: CalendarSource
  readonly sim: boolean
  readonly clock: () => number
  /** The app's language, for the plan folder's refusals. */
  readonly language: () => AppLanguage
  readonly report: (cause: unknown) => void
  readonly log: (line: string) => void
}

export interface ScanListener extends GuardListener {
  /** Settles once the look in flight, if any, is over — for tests and a clean stop. */
  idle(): Promise<void>
}

/** The guard's status and its `/live` read are this look's only when both are this recent: else it is not connected. */
const FRESH_MS = 10_000

const ABSENT_REASONS = { connector: 'NO_CONNECTOR', terminal: 'NO_TERMINAL', route: 'OLD_CONNECTOR' } as const

export function createScanListener(deps: ScanListenerDeps): ScanListener {
  const memory = freshMemory()
  const said = new Set<string>()
  const logOnce = (line: string): void => {
    if (said.has(line)) return
    said.add(line)
    deps.log(line)
  }
  const inbox = createInboxReader({ db: deps.db, exportRoot: deps.exportRoot, journalRoots: deps.journalRoots, sim: deps.sim, language: deps.language, report: deps.report, log: logOnce })
  let filled = false
  let running: Promise<void> | null = null
  let lastWatched: { readonly accountId: string; readonly login: number } | null = null

  /** Which login this look writes for, and how — the watched one, or the last watched one while MetaTrader is away. */
  function targetOf({ status, live }: GuardSeen, nowMs: number): Target | null {
    if (status.state === 'watching') {
      const watched = { accountId: status.account_id, login: status.login }
      lastWatched = watched
      const fresh = live !== null && live.snapshot.account.number === status.login && Math.abs(nowMs - live.atMs) <= FRESH_MS && Math.abs(nowMs - Date.parse(status.at)) <= FRESH_MS
      if (!fresh) return { mode: 'not-connected', ...watched, reason: 'UNREADABLE', connection: 'WATCHING' }
      memory.lastReadAt.set(status.login, live.atMs)
      return { mode: 'live', ...watched, status, live }
    }
    if (status.state === 'unbound') lastWatched = null
    const away = awayOf(status)
    return away === null || lastWatched === null ? null : { mode: 'not-connected', ...lastWatched, ...away }
  }

  async function look(nowMs: number, seen: GuardSeen): Promise<void> {
    let folder: string
    try {
      folder = judgeFolder(deps.exportRoot, deps.journalRoots)
    } catch (cause: unknown) {
      if (!(cause instanceof ScanFolderRefused)) throw cause
      // Not `filled`: the folder's files are read once it is judged good, so an earlier run's are never missed for the run.
      return logOnce(`scan: nothing is written — ${cause.message}`)
    }
    const io: ScanIo = {
      db: deps.db, quotes: deps.quotes, bars: deps.bars, calendar: deps.calendar, clock: deps.clock, log: logOnce, memory, folder, nowMs,
      ready: () => readyFolder(deps.exportRoot, deps.journalRoots),
    }
    if (!filled) await fillNotEnded(io)
    filled = true
    const target = targetOf(seen, nowMs)
    const own = target?.mode === 'live' ? `state_${String(target.login)}_` : null
    for (const [name, window] of memory.windows) if (own === null || !name.startsWith(own)) memory.windows.set(name, notWatched(window))
    let today: LookDay | null = null
    try {
      // One symbol's trouble is reported by itself: it never keeps another's file, or an ending, from being written.
      if (target !== null) today = await writeTarget(io, target, deps.report)
    } finally {
      // Whatever became of this look's own file, the files that must end are ended — never held up by another's failure.
      await endOthers(io, { watchedLogin: target?.login ?? null, unbound: seen.status.state === 'unbound', today })
    }
  }

  return {
    afterGuard(now, seen) {
      if (deps.sim || seen.status.state === 'off') return
      inbox.look(now) // «پلن از چت»'s folder: its own switch, its own look, nothing of MetaTrader's (D-1270)
      const anyOn = listAllScanAccounts(deps.db).some((row) => row.writes === 1)
      if (running !== null) return
      if (filled && memory.notEnded.size === 0 && !anyOn) return
      running = look(now.getTime(), seen).catch(deps.report).finally(() => {
        running = null
      })
    },
    idle: async () => { await Promise.all([running, inbox.idle()]) },
  }
}

/** MetaTrader away, by the guard's word: the reason the last watched login's file says. Null: say nothing new. */
function awayOf(status: GuardStatus): Pick<Extract<Target, { readonly mode: 'not-connected' }>, 'reason' | 'connection'> | null {
  if (status.state === 'absent') return { reason: ABSENT_REASONS[status.reason], connection: 'ABSENT' }
  if (status.state === 'unreadable') return { reason: 'UNREADABLE', connection: 'UNREADABLE' }
  if (status.state === 'clock') return { reason: 'NO_CLOCK', connection: 'CLOCK' }
  return null // starting: the guard has not judged yet; unbound: no login of the journal
}
