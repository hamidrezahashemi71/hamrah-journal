import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Where the app's data lives. One folder, so a backup is a folder copy (D-004).
 * `data/` is gitignored; nothing here is ever committed.
 *
 * `HAMRAH_DATA_ROOT` overrides it, and exists for exactly one caller: the Playwright run.
 * Day 8's e2e tests *write* — they create an account, a card and an image — where day 7's smoke
 * test only read, and against the default path that means every `pnpm test:smoke` leaves junk
 * accounts in his actual journal. It did, six of them, before this line existed.
 *
 * Deliberately not a general "environments" mechanism: there is one user on one machine (D-001).
 * It is a test seam, and the default is the real thing.
 */
export const DATA_ROOT =
  process.env.HAMRAH_DATA_ROOT ?? fileURLToPath(new URL('../../data', import.meta.url))
export const DB_FILE = path.join(DATA_ROOT, 'hamrah.db')
export const MEDIA_ROOT = path.join(DATA_ROOT, 'media')
