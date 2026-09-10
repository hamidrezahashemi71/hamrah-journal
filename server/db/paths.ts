import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Where the app's data lives. One folder, so a backup is a folder copy (D-004).
 * `data/` is gitignored; nothing here is ever committed.
 */
export const DATA_ROOT = fileURLToPath(new URL('../../data', import.meta.url))
export const DB_FILE = path.join(DATA_ROOT, 'hamrah.db')
export const MEDIA_ROOT = path.join(DATA_ROOT, 'media')
