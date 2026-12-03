import fs from 'node:fs'
import path from 'node:path'

import { isJournalFileName } from '../../shared/plan-lines/names.ts'
import { PREP_FOLDER_ENV, prepFolder } from '../prep/files.ts'

/**
 * **The third place the journal writes outside its data root — its own files in «Hamrah Prep»'s folder** (PLAN-LINES-1,
 * D-960; CHART-1, D-1128; `notify-files.ts` is the first, `executor/exec-files.ts` the second): `prep\plans_<login>_<SYMBOL>.csv`
 * (his marked plans), `prep\levels_<login>_<SYMBOL>.csv` (his levels) and `prep\settings_<login>.csv` (what «اندیکاتور»
 * overrides), for the indicator to draw. The folder is the prep watcher's own (`prepFolder`: `HAMRAH_PREP_FOLDER`, else the
 * Common folder's `HamrahJournal\prep`), so a test run that sends one elsewhere sends both. The whole of it is here:
 *
 * - **It writes those three names and nothing else** (`isJournalFileName`, exact patterns — the indicator's own files
 *   start with a digit or are `.txt`) — never a delete, a move or another name (D-939's "never writes there", narrowed
 *   to these files by D-960 and D-1128).
 * - **It never makes a folder.** No prep folder means no «Hamrah Prep» has run on this machine: no one to read them.
 * - **Bytes, never text**: the levels file is UTF-8 and the other two ASCII; what is on the disk is compared byte for byte
 *   (a decoded compare can call a damaged file equal — the plan's §2.3).
 * - **Each write is whole**: `<name>.tmp` first (not `.csv`, so the prep watcher never lists it), then renamed over the
 *   file — the indicator reads the old file or the new one, never half. A rename MetaTrader refuses in the instant it
 *   holds the file open throws, and the pass tries again on its next tick.
 */
export interface PlanLinesFiles {
  /** Whether the folder is there — when it is not, nothing is written. */
  ready(): boolean
  /** The journal's own files now in the folder — none when there is no folder. */
  list(): string[]
  /** The file as it is now, byte for byte, or null when there is none. */
  read(name: string): Uint8Array | null
  /** The file replaced whole by `bytes`. Throws when it could not be. */
  write(name: string, bytes: Uint8Array): void
}

const isMissing = (cause: unknown): boolean => cause instanceof Error && 'code' in cause && cause.code === 'ENOENT'

/**
 * **Where the journal's files are written — and only for his own journal.** A run with `HAMRAH_DATA_ROOT` set (every test,
 * every e2e shard, every scratch copy of `data/`) inherits his `APPDATA`, so it writes only into a `HAMRAH_PREP_FOLDER` it
 * names and otherwise nowhere — `resolveExportRoot`'s rule (D-542), here because a copy of his journal holds his logins and
 * his marks and would draw them on his chart (`data-integrity-reviewer`, PLAN-LINES-1). His logon journal sets neither.
 */
export function planLinesFolder(env: NodeJS.ProcessEnv): string | null {
  const dataRoot = env.HAMRAH_DATA_ROOT?.trim() ?? ''
  const override = env[PREP_FOLDER_ENV]?.trim() ?? ''
  return dataRoot !== '' && override === '' ? null : prepFolder(env)
}

export function createPlanLinesFiles(folder: string | null): PlanLinesFiles {
  const own = (name: string): string => {
    if (folder === null || !isJournalFileName(name) || name !== path.basename(name)) throw new Error(`not one of the journal's files: ${name}`)
    return path.join(folder, name)
  }
  return {
    ready() {
      if (folder === null) return false
      try {
        return fs.statSync(folder).isDirectory()
      } catch (cause: unknown) {
        if (isMissing(cause)) return false
        throw cause
      }
    },
    list() {
      if (folder === null) return []
      try {
        return fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isFile() && isJournalFileName(entry.name)).map((entry) => entry.name)
      } catch (cause: unknown) {
        if (isMissing(cause)) return []
        throw cause
      }
    },
    read(name) {
      try {
        return fs.readFileSync(own(name))
      } catch (cause: unknown) {
        if (isMissing(cause)) return null
        throw cause
      }
    },
    write(name, bytes) {
      const target = own(name)
      const temp = `${target}.tmp`
      fs.writeFileSync(temp, bytes)
      fs.renameSync(temp, target)
    },
  }
}
