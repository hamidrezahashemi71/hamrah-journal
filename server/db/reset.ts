import fs from 'node:fs'
import path from 'node:path'
import { stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline/promises'
import { pathToFileURL } from 'node:url'

import { openDb } from './connection.ts'
import { DEFAULT_DATA_ROOT, dataPathsOf } from './paths.ts'
import { migrate } from './migrate.ts'
import { ResetRefused, resetTargetFrom } from './e2e-root.ts'

/**
 * `pnpm db:reset` — drop a database and re-migrate. **It refuses his journal by default** (14, D-202).
 *
 * It ran unguarded from day 2 to 14 against `DATA_ROOT`, and unset means `data/` — while the e2e reset beside it
 * refused `data/` by name. Which folders may be destroyed is now decided in one place, `e2e-root.ts`:
 *
 * - `HAMRAH_DATA_ROOT` unset or blank → refused, nothing deleted, exit non-zero.
 * - a scratch root → reset, as before.
 * - the journal, or a folder inside it → only when a person, at a terminal, types the folder's full path. No flag:
 *   a flag fits in muscle memory and in a script, and this must fit in neither.
 *
 * The media files go with the database. Keeping them while dropping their rows would leave exactly the orphans the
 * rest of this layer works to prevent. **`backups/` is never touched**, and `takeBackup` copies the media beside the
 * rows — so a backup taken before a mistake restores the journal, screenshots included. Only one taken before it.
 */

/** Asks a person a question; `null` when there is no person to ask (not a terminal). */
export type Confirm = (question: string) => Promise<string | null>

export interface ResetOptions {
  readonly env: NodeJS.ProcessEnv
  /** The folder that is his journal. Injected by tests, so a broken guard can only destroy a temp folder. */
  readonly journalRoot?: string
  /** What his live checkout serves (`live.json`, D-973) — never reset from here. Injected by tests, as `journalRoot` is. */
  readonly servedRoots?: readonly string[]
  /** The checkout whose `data.moved-*` (his old journal after the move) is never reset. Injected by tests. */
  readonly checkoutRoot?: string
  readonly confirm: Confirm
}

export interface ResetReport {
  readonly dbFile: string
  readonly mediaRoot: string
  readonly applied: string[]
}

export async function resetDataRoot({ env, journalRoot = DEFAULT_DATA_ROOT, servedRoots, checkoutRoot, confirm }: ResetOptions): Promise<ResetReport> {
  const { root, isJournal, served } = resetTargetFrom(env, journalRoot, servedRoots, checkoutRoot)
  const { dbFile, mediaRoot, backupsRoot } = dataPathsOf(root)
  if (served) throw new ResetRefused(`${root} is his journal — the one his live checkout serves (hamrah-live\\live.json), or its old folder after the move — db:reset never touches it; nothing was deleted`)

  if (isJournal) {
    const typed = await confirm(
      `\n  ${root} is your journal. Resetting it deletes every account, card and screenshot in it.\n` +
        `  ${backupsRoot} is not touched — restore from there if you took a backup.\n` +
        '  To go on, type the full folder path exactly as shown above: ',
    )
    if (typed === null) throw new ResetRefused(`${root} is the journal, and there is no terminal to confirm it at`)
    if (path.resolve(typed.trim()) !== root) throw new ResetRefused(`The path typed did not match ${root}; nothing was deleted`)
  }

  for (const file of [dbFile, `${dbFile}-wal`, `${dbFile}-shm`]) {
    fs.rmSync(file, { force: true })
  }
  fs.rmSync(mediaRoot, { recursive: true, force: true })
  fs.mkdirSync(mediaRoot, { recursive: true })

  const db = openDb(dbFile)
  try {
    return { dbFile, mediaRoot, applied: migrate(db) }
  } finally {
    db.close()
  }
}

/** A terminal prompt, or `null` when stdin is not one — a pipe or a script cannot confirm on his behalf. */
const askTerminal: Confirm = async (question) => {
  if (!stdin.isTTY) return null
  const terminal = createInterface({ input: stdin, output: stdout })
  try {
    return await terminal.question(question)
  } finally {
    terminal.close()
  }
}

async function main(): Promise<void> {
  try {
    const report = await resetDataRoot({ env: process.env, confirm: askTerminal })
    console.log(`db:reset — dropped ${report.dbFile}`)
    console.log(`db:reset — applied ${String(report.applied.length)} migration(s): ${report.applied.join(', ')}`)
    console.log(`db:reset — cleared ${report.mediaRoot}`)
  } catch (error: unknown) {
    if (!(error instanceof ResetRefused)) throw error
    console.error(`\n  db:reset refused: ${error.message}\n`)
    process.exitCode = 1
  }
}

// Run only as the script, so the test can import the function without resetting anything.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
