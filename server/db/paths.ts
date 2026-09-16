import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Where the app's data lives. One folder, so a backup is a folder copy (D-004).
 * `data/` is gitignored; nothing here is ever committed.
 *
 * **`HAMRAH_DATA_ROOT` points it somewhere else, and the default is the real thing** (13c).
 *
 * It began as a test seam for one caller, the Playwright run: day 8's e2e tests *write*, and against the
 * default path every `pnpm test:smoke` left junk accounts in his actual journal — six of them before the
 * variable existed. It is now also the setting a packaged install or another drive would use, which is
 * why it was made a stated setting on the day it was cheap: the root is read by three things (the
 * database, the media tree, the backups), and moving it later would mean moving his data as well as
 * changing code. No environments mechanism comes with it — one user, one machine (D-001).
 *
 * **Unset means `<repo>/data`, exactly as before.** `main.ts` prints the root it resolved, and says when
 * the variable is set, because a variable left over from a debugging session sends a day's entries
 * somewhere he never looks (D-059).
 */
export const DEFAULT_DATA_ROOT = fileURLToPath(new URL('../../data', import.meta.url))

/**
 * The one reading of the variable — `paths.ts` and the e2e reset (`e2e/reset-journal.ts`) both go through
 * it, so the two cannot disagree about which folder is meant.
 *
 * **A blank value is unset**, where `??` alone would have kept `''`: an empty path resolves against the
 * working directory, so `set HAMRAH_DATA_ROOT=` in a shell would have put a journal wherever the server
 * happened to be started. A relative value is resolved against the working directory, as any path the
 * shell hands over is; the result is always absolute, which is what `/api/health` promises.
 */
export function resolveDataRoot(env: NodeJS.ProcessEnv, fallback: string = DEFAULT_DATA_ROOT): string {
  const configured = env.HAMRAH_DATA_ROOT?.trim() ?? ''
  return configured === '' ? fallback : path.resolve(configured)
}

/**
 * What lives inside a data root — the one statement of the layout, so `pnpm db:reset` can name the files
 * of the root *it* resolved rather than trusting the module constants below to mean the same folder (14).
 *
 * Backups live inside the data root, which is the whole point: D-004 already promises that a
 * backup is a folder copy, so keeping them here means copying `data/` to a USB stick carries them
 * along. It also sets the limit honestly — this protects against a mistake in the app, not
 * against losing the drive — and the UI says so rather than letting it be assumed.
 */
export function dataPathsOf(root: string): { dbFile: string; mediaRoot: string; backupsRoot: string } {
  return {
    dbFile: path.join(root, 'hamrah.db'),
    mediaRoot: path.join(root, 'media'),
    backupsRoot: path.join(root, 'backups'),
  }
}

export const DATA_ROOT = resolveDataRoot(process.env)
const LAYOUT = dataPathsOf(DATA_ROOT)
export const DB_FILE = LAYOUT.dbFile
export const MEDIA_ROOT = LAYOUT.mediaRoot
export const BACKUPS_ROOT = LAYOUT.backupsRoot
