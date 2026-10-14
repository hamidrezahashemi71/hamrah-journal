import fs from 'node:fs'
import path from 'node:path'

import { notifyFolder } from './notify-files.ts'

/**
 * **The recorder's chart pictures, as the journal reaches them** (5L-C, D-547) —
 * `%APPDATA%\MetaQuotes\Terminal\Common\Files\HamrahJournal\shots\`, the one other place beside `notify-files.ts`
 * where this server touches MetaTrader's Common folder. The whole of it is here:
 *
 * - **It lists the folder, reads a file it listed, and removes only a file it has just attached** (`shots.ts`): the
 *   folder is the EA's out-tray and the journal's in-tray, and a picture taken in is a picture taken out. It never
 *   writes into the folder, never renames, and touches nothing outside it — every name is reduced to its last part.
 * - **It creates `shots\` only inside a `HamrahJournal\` the EA already made**, so the EA's move into Common has
 *   somewhere to land; on a machine with no MetaTrader nothing is created and the list is empty.
 * - **No folder is an empty list; anything else is thrown**, and the caller reports it without stopping the tick.
 */
export interface ShotFiles {
  list(): string[]
  /** The file's size in bytes, read before it is read. */
  size(name: string): number
  read(name: string): Buffer
  remove(name: string): void
}

/** The pictures' folder, from this process's own `%APPDATA%`. Null when it is unset. */
export function shotsFolder(env: NodeJS.ProcessEnv): string | null {
  const folder = notifyFolder(env)
  return folder === null ? null : path.join(folder, 'shots')
}

/** What a guard with no folder of pictures reads: nothing. */
export const NO_SHOTS: ShotFiles = {
  list: () => [],
  size: () => 0,
  read: () => Buffer.alloc(0),
  remove: () => undefined,
}

const isMissing = (cause: unknown): boolean => cause instanceof Error && 'code' in cause && cause.code === 'ENOENT'

export function createShotFiles(folder: string | null): ShotFiles {
  if (folder === null) return NO_SHOTS
  const at = (name: string): string => path.join(folder, path.basename(name))
  return {
    list() {
      if (!fs.existsSync(folder)) {
        if (!fs.existsSync(path.dirname(folder))) return []
        fs.mkdirSync(folder)
      }
      try {
        return fs.readdirSync(folder)
      } catch (cause: unknown) {
        if (isMissing(cause)) return []
        throw cause
      }
    },
    size: (name) => fs.statSync(at(name)).size,
    read: (name) => fs.readFileSync(at(name)),
    remove: (name) => { fs.rmSync(at(name), { force: true }) },
  }
}
