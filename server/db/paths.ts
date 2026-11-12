import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { defaultDataRootOf, servedJournalRoots } from './live-config.ts'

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
 * **Unset means `<repo>/data`, exactly as before — unless this checkout is the live one** (DEPLOY-1, D-969): then its
 * `live.json` names his journal's folder, by absolute path (`live-config.ts`). `main.ts` prints the root it resolved, and
 * says when the variable is set, because a variable left over from a debugging session sends a day's entries somewhere
 * he never looks (D-059).
 */
/** The checkout this code runs from — the development tree or `hamrah-live`. */
export const CHECKOUT_ROOT = fileURLToPath(new URL('../..', import.meta.url))
const DEFAULT_DATA = defaultDataRootOf(CHECKOUT_ROOT)
export const DEFAULT_DATA_ROOT = DEFAULT_DATA.root
/** `live.json` in the live checkout; `checkout` (its own `data/`) everywhere else. */
export const DEFAULT_DATA_ROOT_SOURCE = DEFAULT_DATA.source

/**
 * **His live journal, as the guards must see it from here — read when asked** (D-973): the folder the sibling live
 * checkout's `live.json` serves (`hamrah-data` after the move; `[]` in the live checkout itself, whose own root is
 * `DEFAULT_DATA_ROOT`). Every guard that keeps tests and scratch processes off his journal checks these beside its own
 * default root — a parameter, so a test hands its own and never depends on what this machine's `hamrah-live` names.
 */
export const servedJournalRootsHere = (): string[] => servedJournalRoots(CHECKOUT_ROOT)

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
export function dataPathsOf(root: string): { dbFile: string; mediaRoot: string; backupsRoot: string; secretsRoot: string } {
  return {
    dbFile: path.join(root, 'hamrah.db'),
    mediaRoot: path.join(root, 'media'),
    backupsRoot: path.join(root, 'backups'),
    // 5L-D (D-553): his Telegram bot token. A backup is the database and the images it names, so nothing here is in one.
    secretsRoot: path.join(root, 'secrets'),
  }
}

/** Beside the repository, not inside it and not inside `data/`: `C:\Forex Trading\journal-exports` on his machine. */
export const DEFAULT_EXPORT_ROOT = fileURLToPath(new URL('../../../journal-exports', import.meta.url))

/**
 * **Where the AI packages are written** (owner's item 9, D-542) — a folder he opens with Claude, outside the journal.
 *
 * - **A journal that is not his — any run with `HAMRAH_DATA_ROOT` set, which is every test, every e2e shard and every
 *   scratch copy — exports inside its own data root**, under `exports/`, whatever else is set. Those runs inherit his
 *   environment, so a folder he names for himself must not be one they can write into (`data-integrity-reviewer`).
 * - The journal at the default data root — his — exports to `HAMRAH_EXPORT_ROOT` when he sets it, and otherwise to the
 *   default beside the repository.
 */
export function resolveExportRoot(env: NodeJS.ProcessEnv, fallback: string = DEFAULT_EXPORT_ROOT): string {
  const dataRoot = env.HAMRAH_DATA_ROOT?.trim() ?? ''
  if (dataRoot !== '') return path.join(path.resolve(dataRoot), 'exports')
  const configured = env.HAMRAH_EXPORT_ROOT?.trim() ?? ''
  return configured === '' ? fallback : path.resolve(configured)
}

export const DATA_ROOT = resolveDataRoot(process.env)
/** `HAMRAH_DATA_ROOT` named this root — the same blank-is-unset reading as `resolveDataRoot`. */
export const DATA_ROOT_NAMED = (process.env.HAMRAH_DATA_ROOT?.trim() ?? '') !== ''
const LAYOUT = dataPathsOf(DATA_ROOT)
export const DB_FILE = LAYOUT.dbFile
export const MEDIA_ROOT = LAYOUT.mediaRoot
export const BACKUPS_ROOT = LAYOUT.backupsRoot
export const SECRETS_ROOT = LAYOUT.secretsRoot
export const EXPORT_ROOT = resolveExportRoot(process.env)
