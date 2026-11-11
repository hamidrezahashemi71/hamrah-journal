import fs from 'node:fs'
import path from 'node:path'

import { isPlanLinesFileName } from '../../shared/plan-lines/file.ts'
import { notifyFolder } from '../live/notify-files.ts'

/**
 * **The «Hamrah Prep» indicator's folder — read, never written** (PREP-1, D-939):
 * `%APPDATA%\MetaQuotes\Terminal\Common\Files\HamrahJournal\prep\`, beside the recorder's files.
 *
 * - The journal lists its `.csv` files and reads them; it never writes, moves, deletes or creates anything there — the
 *   indicator owns the folder, and a file it is rewriting at this instant must still be its own when it finishes —
 *   **but its own one file**, `plans_<login>_<SYMBOL>.csv` (PLAN-LINES-1, D-960: `server/plan-lines/files.ts`), which this
 *   listing passes by: it is the journal's, and no prep.
 * - **`HAMRAH_PREP_FOLDER` names another** — every e2e shard sets one under its own journal (`prep-folder.test.ts`), so
 *   no test run ever reads his real files, as `HAMRAH_EXEC_FOLDER` keeps every run out of his executor's (D-707).
 * - "No such folder" is an empty folder: no indicator has run on this machine yet.
 */
export const PREP_FOLDER_ENV = 'HAMRAH_PREP_FOLDER'
export const PREP_SUBFOLDER = 'prep'

export function prepFolder(env: NodeJS.ProcessEnv): string | null {
  const override = env[PREP_FOLDER_ENV]?.trim()
  if (override !== undefined && override !== '') return path.resolve(override)
  const recorder = notifyFolder(env)
  return recorder === null ? null : path.join(recorder, PREP_SUBFOLDER)
}

/** A file as listed: its name and what changes when it is rewritten. */
export interface PrepListing {
  readonly name: string
  readonly modifiedMs: number
  readonly size: number
}

export interface PrepFiles {
  /** The folder's `.csv` files — none when there is no folder. Throws on anything but "not there". */
  list(): PrepListing[]
  /** A file's text, read byte for byte (latin1), or null when it went away between the listing and the read. */
  read(name: string): string | null
}

const isMissing = (cause: unknown): boolean => cause instanceof Error && 'code' in cause && cause.code === 'ENOENT'

export function createPrepFiles(folder: string | null): PrepFiles {
  return {
    list() {
      if (folder === null) return []
      let names: fs.Dirent[]
      try {
        names = fs.readdirSync(folder, { withFileTypes: true })
      } catch (cause: unknown) {
        if (isMissing(cause)) return []
        throw cause
      }
      return names.flatMap((entry) => {
        if (!entry.isFile() || !entry.name.endsWith('.csv') || isPlanLinesFileName(entry.name)) return []
        try {
          const stat = fs.statSync(path.join(folder, entry.name))
          return [{ name: entry.name, modifiedMs: stat.mtimeMs, size: stat.size }]
        } catch (cause: unknown) {
          if (isMissing(cause)) return []
          throw cause
        }
      })
    },
    read(name) {
      if (folder === null) return null
      try {
        // latin1: every byte is a character, so a stray non-ASCII byte is a refused line, never a thrown read.
        return fs.readFileSync(path.join(folder, path.basename(name)), 'latin1')
      } catch (cause: unknown) {
        if (isMissing(cause)) return null
        throw cause
      }
    },
  }
}
