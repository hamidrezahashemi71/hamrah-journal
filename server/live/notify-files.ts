import fs from 'node:fs'
import path from 'node:path'

import { QUEUE_FILE, QUEUE_HEADER } from '../../shared/live-guard/notify/queue-line.ts'

/**
 * **The first of the three places the journal touches MetaTrader's Common folder** (5L-A-2, D-395; the second, the plan
 * executor's `exec\` folder beneath it, is all of `server/executor/exec-files.ts` — EXEC-1, D-707; the third, its one
 * plans file in the indicator's `prep\`, all of `server/plan-lines/files.ts` — PLAN-LINES-1, D-960) —
 * `%APPDATA%\MetaQuotes\Terminal\Common\Files\HamrahJournal\`, the folder the recorder EA already writes its event
 * files to. It is the first thing this server writes outside its data root, and the whole of it is here:
 *
 * - **It appends to one file, `notify-queue.csv`, and writes nothing else.** It never deletes, renames or truncates:
 *   the EA may have the file open, and a line the EA has read must still be there when it reads again.
 * - **It reads three files and no others** — the queue, and the EA's two (`notify-sent-…`, `notify-reader-…`).
 * - **It creates the `HamrahJournal` folder only inside a Common folder that already exists.** On a machine with no
 *   MetaTrader nothing is created, and the append is refused.
 * - **"No such file" is an answer (`null`); anything else is thrown.** A file the EA is rewriting at this instant must
 *   not read as "no recorder has ever run here".
 */
export interface NotifyFiles {
  /** The file's text, or null when there is no such file. Throws when it is there and could not be read. */
  read(name: string): string | null
  /** One complete line onto the queue. Throws when it could not be written. */
  appendQueue(line: string): void
}

export const RECORDER_FOLDER_ENV = 'HAMRAH_RECORDER_FOLDER'

/**
 * The recorder's folder, from this process's own `%APPDATA%` — the same one the connector reads. Null when unset.
 * `HAMRAH_RECORDER_FOLDER` names another **in the SIM journal only** (`HAMRAH_INSTANCE=SIM`): its fake recorder's folder,
 * so no SIM path reaches MetaTrader's Common folder (SIM-D6, D-734). His journal ignores it, so a variable leaked into
 * his logon environment can never move his recorder, his pictures or his executor (data-integrity-reviewer, SIM-1).
 */
export function notifyFolder(env: NodeJS.ProcessEnv): string | null {
  const named = env.HAMRAH_INSTANCE?.trim() === 'SIM' ? env[RECORDER_FOLDER_ENV]?.trim() : undefined
  if (named !== undefined && named !== '') return path.resolve(named)
  const appData = env.APPDATA?.trim()
  return appData === undefined || appData === '' ? null : path.join(appData, 'MetaQuotes', 'Terminal', 'Common', 'Files', 'HamrahJournal')
}

const isMissing = (cause: unknown): boolean => cause instanceof Error && 'code' in cause && cause.code === 'ENOENT'

export function createNotifyFiles(folder: string | null): NotifyFiles {
  return {
    read(name) {
      if (folder === null) return null
      try {
        // latin1: every byte is a character, so a stray non-ASCII byte is parsed as a bad line, never thrown on.
        return fs.readFileSync(path.join(folder, path.basename(name)), 'latin1')
      } catch (cause: unknown) {
        if (isMissing(cause)) return null
        throw cause
      }
    },
    appendQueue(line) {
      if (folder === null || !fs.existsSync(path.dirname(folder))) throw new Error('MetaTrader’s Common folder is not on this machine: the notify queue was not written')
      if (!fs.existsSync(folder)) fs.mkdirSync(folder)
      const file = path.join(folder, QUEUE_FILE)
      fs.appendFileSync(file, fs.existsSync(file) ? line : `${QUEUE_HEADER}\r\n${line}`, 'latin1')
    },
  }
}
