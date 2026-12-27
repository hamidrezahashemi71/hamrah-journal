import type { AppLanguage } from '../../shared/schemas/telegram-settings.ts'
import { wasOffered, type PlanInboxRow } from '../../shared/schemas/plan-inbox.ts'
import { dayOfInboxFile, INBOX_READS_A_LOOK } from '../../shared/scan/inbox.ts'
import { OUTSIDE_MAX_BYTES } from '../../shared/scan/outside-text.ts'
import type { PlanBlock } from '../../shared/scan/plan-block.ts'
import { refusalLine, type BlockRefusal } from '../../shared/scan/plan-block-refusal.ts'
import { ageOfBlock, expiryUnixOf, seedOfBlock } from '../../shared/scan/plan-block-seed.ts'
import type { Db } from '../db/connection.ts'
import { listInstruments } from '../repository/instruments.ts'
import { getInboxRow, isFinalInboxRow, lapseInboxRow, listReadyInboxRows, offererOf, recordInboxRow, replaceInboxRow, stampInboxRow } from '../repository/plan-inbox.ts'
import { listSetups } from '../repository/setups.ts'
import { folderNowOf, INBOX_FOLDER, readPlain } from './files.ts'
import { anyFileSwitch, openDoors, type OpenDoor } from './inbox-doors.ts'
import { listPlanFiles, type PlanFile } from './inbox-files.ts'
import { readFileBytes } from './inbox-judge.ts'

/**
 * **The plan folder's reader** (SCAN-2, D-1270; the plan's §3B) — a second look of the scan listener, after the guard, one at a time
 * and with no timer of its own. It reads files and writes `plan_inbox` rows: **no card is made here, nothing is sent, and no file is
 * written, moved or removed.**
 *
 * - **Off is absent**: with no account's folder switch on it returns before it touches the disk; never in the simulator.
 * - A file is opened when it is new or changed, and at most `INBOX_READS_A_LOOK` a look. A ready one is opened once more after a
 *   restart, for its expiry, which its row does not keep; one of another login, when the open doors change.
 * - **One file's trouble is its own**: it is logged once, and the look goes on.
 * - **A switch turned off stops the look it finds running**: the doors are asked again at every file, and before every write.
 * - A block whose file is gone and stands under another name is offered by that name; no row is changed for a missing file alone.
 * - The judging and its write are one synchronous step on the row as it stands then: a plan made while the file was being read
 *   is never written over.
 */
export interface InboxReaderDeps {
  readonly db: Db
  readonly exportRoot: string
  readonly journalRoots: readonly string[]
  readonly sim: boolean
  /** The language a refusal is written in: the app's, as the page last reported it. */
  readonly language: () => AppLanguage
  readonly report: (cause: unknown) => void
  readonly log: (line: string) => void
}

export interface InboxReader {
  /** Starts a look and returns; a look still in flight is left to end. */
  look(now: Date): void
  idle(): Promise<void>
}

export function createInboxReader(deps: InboxReaderDeps): InboxReader {
  const { db } = deps
  /** Each ready block's expiry on the broker's clock, null for none — by its identity, so another block of the same file asks again. */
  const expiries = new Map<string, number | null>()
  /** Which doors were open when a file was found to be another login's. */
  const strangers = new Map<string, string>()
  /** Files that could not be read: asked last, so they never use up a look's twenty. */
  const failing = new Set<string>()
  let running: Promise<void> | null = null

  function lapse(doors: readonly OpenDoor[]): void {
    for (const row of listReadyInboxRows(db)) {
      const door = doors.find((one) => one.account.id === row.account_id)
      if (door === undefined) continue
      const expiry = expiries.get(row.block_sha256 ?? '') ?? null
      if (dayOfInboxFile(row.file_name) !== door.today || (expiry !== null && expiry <= door.brokerNow)) lapseInboxRow(db, row.file_name)
    }
  }

  /** The row that offers this block from a file that is no longer in the folder: listed days only, for no other day's names are read. */
  function goneOffererOf(row: Pick<PlanInboxRow, 'account_id' | 'block_sha256' | 'file_name'>, listed: Listed): PlanInboxRow | null {
    const offerer = offererOf(db, row)
    if (offerer === null || offerer === 'CARD' || offerer.state !== 'READY') return null
    return listed.days.has(dayOfInboxFile(offerer.file_name)) && !listed.names.has(offerer.file_name) ? offerer : null
  }

  function isToRead(file: PlanFile, doorsKey: string, listed: Listed): boolean {
    const row = getInboxRow(db, file.name)
    if (row === null || row.size_bytes !== file.size_bytes || row.mtime_ms !== file.mtime_ms) return true
    if (row.state === 'SEEN_BEFORE') return offererOf(db, row) === null || goneOffererOf(row, listed) !== null
    return (row.state === 'READY' && !expiries.has(row.block_sha256 ?? '')) || (row.state === 'OTHER_LOGIN' && strangers.get(file.name) !== doorsKey)
  }

  /** The row a file read whole comes to. */
  function rowOfBlock(block: PlanBlock, doors: readonly OpenDoor[], now: Date, fileDay: string): Pick<PlanInboxRow, 'state' | 'refusal' | 'account_id' | 'age_seconds'> {
    const refused = (refusal: BlockRefusal, door: OpenDoor | null) =>
      ({ state: 'REFUSED', refusal: refusalLine(refusal, deps.language()), account_id: door?.account.id ?? null, age_seconds: door === null ? null : ageOfBlock(block, door.brokerNow) }) as const
    const login = block.values.login
    if (login === undefined) return refused({ line: block.line, why: { why: 'MISSING', key: 'login' } }, null)
    const door = doors.find((one) => one.login === login.value)
    if (door === undefined) return { state: 'OTHER_LOGIN', refusal: null, account_id: null, age_seconds: null }
    const read = seedOfBlock(block, { instruments: listInstruments(db, door.account.id), setups: listSetups(db), brokerNow: door.brokerNow, login: door.login, seenAt: now.toISOString() })
    if (!read.ok && read.refusal.why.why !== 'PASSED') return refused(read.refusal, door)
    // The name's day is the account's own broker's: a file dated by another broker's clock is not today's either.
    return { state: read.ok && fileDay === door.today ? 'READY' : 'LAPSED', refusal: null, account_id: door.account.id, age_seconds: ageOfBlock(block, door.brokerNow) }
  }

  /** Read, judged and written; nothing when the file went, or the last door was shut, while it was read. */
  async function readOne(folder: string, file: PlanFile, now: Date, listed: Listed): Promise<void> {
    const opened = await readPlain(folder, file.name, OUTSIDE_MAX_BYTES)
    const doors = openDoors(db, folder, now) // as they are now: one may have been shut while the file was read
    if (opened === null || doors.length === 0) return
    const stamps = { file_name: file.name, size_bytes: opened.size_bytes, mtime_ms: opened.mtime_ms }
    const before = getInboxRow(db, file.name)
    if (before !== null && isFinalInboxRow(before)) {
      stampInboxRow(db, stamps)
      return
    }
    const read = readFileBytes(opened.bytes, opened.mtime_ms, now.getTime())
    if (read.read === 'WAIT') return
    if (read.read === 'REFUSED') {
      recordInboxRow(db, { ...stamps, state: 'REFUSED', refusal: refusalLine(read.refusal, deps.language()), block_sha256: null, age_seconds: null, seen_at: now.toISOString(), card_id: null, account_id: null })
      return
    }
    const { block } = read
    const judged = rowOfBlock(block, doors, now, dayOfInboxFile(file.name))
    const gone = wasOffered(judged.state) ? goneOffererOf({ account_id: judged.account_id, block_sha256: block.sha256, file_name: file.name }, listed) : null
    // The first read of a block is what its age is of: the same block read again keeps it, unless its age was not known then.
    const first = gone ?? before
    const same = first !== null && first.block_sha256 === block.sha256 && (first.age_seconds !== null || judged.age_seconds === null) ? first : null
    const row: PlanInboxRow = { ...stamps, ...judged, block_sha256: block.sha256, card_id: null, age_seconds: same?.age_seconds ?? judged.age_seconds, seen_at: same?.seen_at ?? now.toISOString() }
    if (gone === null) recordInboxRow(db, row)
    else replaceInboxRow(db, gone.file_name, row)
    if (judged.state === 'OTHER_LOGIN') strangers.set(file.name, keyOf(doors))
    expiries.set(block.sha256, expiryUnixOf(block))
  }

  async function lookNow(now: Date): Promise<void> {
    const folder = folderNowOf(deps.exportRoot, deps.journalRoots, INBOX_FOLDER)
    const doors = openDoors(db, folder, now)
    if (folder === null || doors.length === 0) return
    lapse(doors)
    const days = new Set(doors.map((one) => one.today))
    const files = (await listPlanFiles(folder, days).catch((cause: unknown) => { deps.log(`scan: the plan folder was not listed — ${messageOf(cause)}`); return null })) ?? []
    const listed: Listed = { days, names: new Set(files.map((file) => file.name)) }
    let reads = 0
    for (const file of [...files.filter((one) => !failing.has(one.name)), ...files.filter((one) => failing.has(one.name))]) {
      const open = openDoors(db, folder, now)
      if (reads === INBOX_READS_A_LOOK || open.length === 0) break
      try {
        if (!isToRead(file, keyOf(open), listed)) continue
        reads += 1
        await readOne(folder, file, now, listed)
        failing.delete(file.name)
      } catch (cause: unknown) {
        failing.add(file.name)
        deps.log(`scan: ${file.name} was not read — ${messageOf(cause)}`)
      }
    }
    lapse(openDoors(db, folder, now)) // a ready one read again after a restart may have passed its time
  }

  return {
    look(now) {
      if (deps.sim || running !== null || !anyFileSwitch(db)) return
      running = lookNow(now).catch(deps.report).finally(() => { running = null })
    },
    idle: () => running ?? Promise.resolve(),
  }
}

/** The days whose names a look listed, and the names it found. */
interface Listed {
  readonly days: ReadonlySet<string>
  readonly names: ReadonlySet<string>
}

const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))
const keyOf = (doors: readonly OpenDoor[]): string => doors.map((one) => `${one.account.id}:${one.login}`).sort().join('|')
