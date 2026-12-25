import { z } from 'zod'

import type { DayEdge } from '../../shared/day-pause/rule.ts'
import { SCAN_FORMAT, SCAN_STATUSES, type ENDED_REASONS } from '../../shared/scan/schema.ts'
import { endedState, stateJson } from '../../shared/scan/state.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { dayEdgeOf } from '../http/account-broker-day.ts'
import { accountBoundTo } from '../repository/accounts.ts'
import { scanEnabledFor, writableAccount } from './enabled.ts'
import { ALWAYS, listStateFiles, plainFileExists, readCapped, ScanFolderRefused, writeWhole } from './files.ts'
import { entryOfName, localOffsetAt, type ScanIo, type StateEntry } from './memory.ts'

/**
 * **A file is ENDED once, and only when it should be** (SCAN-1 commit 4, D-1194; the plan's §4.2, MAJOR 1) — the header
 * alone, so no figure outlives the switch. A login's file is ended `SWITCHED_OFF` when its account is off (his switch, a
 * consent he gave to an older line or another folder, a restore without the list), and `OTHER_LOGIN` when no live account
 * of the journal holds that login any more (archived, deleted, unbound, the simulator's) or MetaTrader shows another login.
 * The files this run must still end are the ones it wrote and the ones it found in the folder at its first look, by their
 * header alone; each is ended once, then forgotten. A file of the watched login left from an EARLIER broker day, whose
 * symbol is not one of the new day's, is ended `DAY_OVER` at the new day's first look (D-1224): never left looking live.
 */
type EndedReason = (typeof ENDED_REASONS)[number]
const ENDED = SCAN_STATUSES[2]

/** A file's own header — its format, its status and its broker day — and nothing else read of it. */
const HeaderSchema = z.object({ format: z.literal(SCAN_FORMAT), status: z.enum(SCAN_STATUSES), clock: z.object({ broker_day: z.string() }).nullable().catch(null) })
type Header = z.infer<typeof HeaderSchema>

/** What this look found the watched login's day to be: its broker day, and the symbols whose files it writes. */
export interface LookDay {
  readonly day: string
  readonly symbols: readonly string[]
}

/** Whom this look is about: the login (null when none), whether MetaTrader shows an unbound one, and its day once read. */
export interface EndingLook {
  readonly watchedLogin: number | null
  readonly unbound: boolean
  readonly today: LookDay | null
}

/** The state files of the folder that say something other than ENDED: read once, at the run's first look. */
export async function fillNotEnded(io: ScanIo): Promise<void> {
  for (const name of await listStateFiles(io.folder)) {
    const entry = entryOfName(name)
    if (entry === null) continue
    const header = await headerOf(io, name)
    if (header !== null && header.status !== ENDED) io.memory.notEnded.set(name, { ...entry, brokerDay: header.clock?.broker_day ?? null })
  }
}

async function headerOf(io: ScanIo, name: string): Promise<Header | null> {
  let bytes: Buffer | null
  try {
    bytes = await readCapped(io.folder, name)
  } catch (cause: unknown) {
    if (!(cause instanceof ScanFolderRefused)) throw cause
    io.log(`scan: ${name} is not read — ${cause.message}`)
    return null
  }
  if (bytes === null) return null
  try {
    const parsed = HeaderSchema.safeParse(JSON.parse(bytes.toString('utf8')))
    return parsed.success ? parsed.data : null
  } catch {
    return null // not JSON: not a file of ours to end
  }
}

/** The live account of the journal that holds a login now — null when none may have a snapshot. */
function holderOf(db: Db, login: number): Account | null {
  const account = accountBoundTo(db, login)
  return account === null ? null : writableAccount(db, account.id, login)
}

/**
 * **Why a file must end now, or null when it stands.** `DAY_OVER` only for the watched login, on a look that read its
 * day, and for a file that says an earlier day and a symbol the new day does not write: a symbol of today whose write
 * failed this minute is tried again, never ended.
 */
export function endedReasonOf(io: ScanIo, entry: StateEntry, { watchedLogin, unbound, today }: EndingLook): EndedReason | null {
  const account = holderOf(io.db, entry.login)
  if (account === null) return 'OTHER_LOGIN'
  if (!scanEnabledFor(io.db, account.id, io.folder)) return 'SWITCHED_OFF'
  if ((watchedLogin !== null && watchedLogin !== entry.login) || unbound) return 'OTHER_LOGIN'
  if (watchedLogin === null || today === null || entry.brokerDay === null) return null
  return entry.brokerDay < today.day && !today.symbols.includes(entry.symbol) ? 'DAY_OVER' : null
}

/**
 * Ends every file that must end now — each written once; a refused one is tried again next look. Asked at the end of
 * every look, so a look that lost its switch before its rename ends its own file here, never LIVE.
 */
export async function endOthers(io: ScanIo, look: EndingLook): Promise<void> {
  for (const [name, entry] of [...io.memory.notEnded]) {
    try {
      const reason = endedReasonOf(io, entry, look)
      if (reason !== null) await writeEnded(io, name, entry, reason)
    } catch (cause: unknown) {
      // One file's trouble never keeps another from ending. A file that can never be ended by this contract — not a plain
      // file any more, or a name its header cannot carry — is forgotten; anything else is tried again next look.
      const never = cause instanceof ScanFolderRefused || cause instanceof z.ZodError
      if (never) io.memory.notEnded.delete(name)
      io.log(`scan: ${name} — ${never ? 'cannot be ENDED; left as it is' : 'not ENDED this look'}: ${cause instanceof Error ? cause.message : 'an error'}`)
    }
  }
}

async function writeEnded(io: ScanIo, name: string, entry: StateEntry, reason: EndedReason): Promise<void> {
  // A file he removed has nothing to end — and none is made in its place, nor the folder made again for it.
  if (!plainFileExists(io.folder, name)) {
    io.memory.notEnded.delete(name)
    return
  }
  const folder = await io.ready() // judged again before the write (H7)
  // The clock of whichever account holds the login still — an archived one's too; none when it was deleted or unbound.
  const account = accountBoundTo(io.db, entry.login)
  const writtenAtMs = io.clock()
  const text = stateJson(endedState({
    writtenAtMs, localOffsetMinutes: localOffsetAt(writtenAtMs), brokerOffsetMinutes: brokerOffsetOf(account === null ? null : dayEdgeOf(io.db, account, new Date(writtenAtMs))),
    login: entry.login, symbol: entry.symbol, reason,
  }))
  const result = await writeWhole(folder, name, text, ALWAYS)
  if (result === 'written') io.memory.notEnded.delete(name)
  else io.log(`scan: ${name} is not ENDED yet — the rename was ${result}; again next look`)
}

/** The broker's offset the day was read with — null with no clock (a deleted account's offsets went with it). */
function brokerOffsetOf(edge: DayEdge | null): number | null {
  if (edge === null || edge.clock.zone !== 'broker') return null
  return edge.clock.offset_minutes
}
