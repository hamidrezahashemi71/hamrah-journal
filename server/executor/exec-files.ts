import fs from 'node:fs'
import path from 'node:path'

import { EXEC_FOLDER } from '../../shared/executor/protocol.ts'
import { notifyFolder } from '../live/notify-files.ts'

/**
 * **The executor's folder in MetaTrader's Common folder** (EXEC-1 items 4, 6, 7; spec §3) —
 * `…\Common\Files\HamrahJournal\exec\`. The second place the journal writes outside its data root (`notify-files.ts`
 * is the first, D-707; `plan-lines/files.ts` the third, its one plans file — PLAN-LINES-1, D-960). The whole of it is here:
 *
 * - **It writes request files only, each whole**: written as `.tmp-<name>` beside, then renamed to `req-…txt`, so the
 *   EA never reads half a request. It never appends, never overwrites a request, and never deletes anything — the EA's
 *   acks and heartbeat are the EA's.
 * - **It reads the EA's acks and heartbeat**, by name, and lists the folder for acks.
 * - **It creates `exec\` only inside a Common folder that already exists.** On a machine with no MetaTrader nothing is
 *   created, and a send is refused.
 * - **`HAMRAH_EXEC_FOLDER` names another folder** — the e2e shards' own (`playwright.config.ts`) and the tests' temp
 *   folders — so no test run can write into his real MetaTrader folder (rule 18; `exec-folder.test.ts` holds it).
 * - **"No such file" is `null`; anything else is thrown**, as `notify-files.ts` reads.
 */
export interface ExecFiles {
  /** Whether a request file of this name is already there — an id is never reused (spec §3). */
  has(name: string): boolean
  /** The request, whole: `.tmp-` then rename. Throws when it could not be written; nothing is left behind. */
  writeRequest(name: string, text: string): void
  /** Every file name in the folder; empty when there is no folder. */
  list(): string[]
  /** A file's text, or null when it is not there. */
  read(name: string): string | null
  /** A file's modification instant in ms, or null when it is not there. */
  modifiedMs(name: string): number | null
}

export const EXEC_FOLDER_ENV = 'HAMRAH_EXEC_FOLDER'

/** The folder: `HAMRAH_EXEC_FOLDER` when set, else the recorder's folder's `exec\`. Null with neither. */
export function execFolder(env: NodeJS.ProcessEnv): { readonly folder: string; readonly override: boolean } | null {
  const override = env[EXEC_FOLDER_ENV]?.trim()
  if (override !== undefined && override !== '') return { folder: path.resolve(override), override: true }
  const recorder = notifyFolder(env)
  return recorder === null ? null : { folder: path.join(recorder, EXEC_FOLDER), override: false }
}

const isMissing = (cause: unknown): boolean => cause instanceof Error && 'code' in cause && cause.code === 'ENOENT'

export function createExecFiles(where: { readonly folder: string; readonly override: boolean } | null): ExecFiles {
  const folder = where?.folder ?? null
  const at = (name: string): string => path.join(folder ?? '', path.basename(name))
  return {
    has(name) {
      return folder !== null && fs.existsSync(at(name))
    },
    writeRequest(name, text) {
      if (where === null || folder === null) throw new Error('no executor folder: MetaTrader’s Common folder is not on this machine')
      const common = path.dirname(path.dirname(folder)) // …\Common\Files, for the real folder
      if (!where.override && !fs.existsSync(common)) throw new Error('MetaTrader’s Common folder is not on this machine: the request was not written')
      fs.mkdirSync(folder, { recursive: true })
      const file = at(name)
      if (fs.existsSync(file)) throw new Error(`a request named ${path.basename(name)} is already there — an id is never reused`)
      const temporary = path.join(folder, `.tmp-${path.basename(name)}`)
      try {
        fs.writeFileSync(temporary, text, { encoding: 'utf8', flag: 'wx' })
        fs.renameSync(temporary, file)
      } catch (cause: unknown) {
        // A failed write leaves nothing the EA could read: the temporary is overwritten empty, never a half request.
        if (fs.existsSync(temporary)) fs.writeFileSync(temporary, '')
        throw cause
      }
    },
    list() {
      if (folder === null) return []
      try {
        return fs.readdirSync(folder)
      } catch (cause: unknown) {
        if (isMissing(cause)) return []
        throw cause
      }
    },
    read(name) {
      if (folder === null) return null
      try {
        return fs.readFileSync(at(name), 'utf8')
      } catch (cause: unknown) {
        if (isMissing(cause)) return null
        throw cause
      }
    },
    modifiedMs(name) {
      if (folder === null) return null
      try {
        return fs.statSync(at(name)).mtimeMs
      } catch (cause: unknown) {
        if (isMissing(cause)) return null
        throw cause
      }
    },
  }
}
