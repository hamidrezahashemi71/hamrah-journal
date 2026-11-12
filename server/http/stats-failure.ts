import type { StatsFailure } from '../../shared/stats-failure.ts'
import { DatasetIncoherent } from '../analytics/dataset-error.ts'

/** SQLite's answers that mean "not this moment": a lock held, or the WAL index not ready for a read-only reader. */
const MOMENTARY = ['SQLITE_BUSY', 'SQLITE_LOCKED', 'SQLITE_PROTOCOL', 'SQLITE_READONLY_RECOVERY', 'SQLITE_READONLY_CANTINIT', 'SQLITE_READONLY_CANTLOCK']
/** SQLite's answers that mean the file itself could not be opened or read. */
const UNREADABLE = ['SQLITE_CANTOPEN', 'SQLITE_IOERR', 'SQLITE_NOTADB', 'SQLITE_CORRUPT']

const startsAny = (code: string, prefixes: readonly string[]): boolean => prefixes.some((prefix) => code.startsWith(prefix))

/**
 * **The name of a failed statistics read** (UX-8 B3, D-981) — by the class of what was thrown, never by its words.
 * Extended codes (`SQLITE_BUSY_SNAPSHOT`, `SQLITE_IOERR_SHORT_READ`, …) fall in with their primary code.
 */
export function statsFailureOfCause(cause: unknown): StatsFailure {
  if (cause instanceof DatasetIncoherent) return 'DATA_INCOHERENT'
  const code: unknown = typeof cause === 'object' && cause !== null ? (cause as { code?: unknown }).code : undefined
  if (typeof code !== 'string') return 'UNKNOWN'
  if (startsAny(code, MOMENTARY)) return 'JOURNAL_BUSY'
  if (startsAny(code, UNREADABLE)) return 'JOURNAL_UNREADABLE'
  return 'UNKNOWN'
}
