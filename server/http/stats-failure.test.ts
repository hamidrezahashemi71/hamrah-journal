import { describe, expect, it } from 'vitest'

import { statsFailureOf } from '../../shared/stats-failure.ts'
import { DatasetIncoherent } from '../analytics/dataset-error.ts'
import { statsFailureOfCause } from './stats-failure.ts'

/** An error as better-sqlite3 throws it: a message and SQLite's own code. */
const sqlite = (code: string): Error => Object.assign(new Error(code.toLowerCase()), { code })

describe('the name of a failed statistics read (UX-8 B3, D-981)', () => {
  it.each([
    ['SQLITE_BUSY', 'JOURNAL_BUSY'],
    ['SQLITE_BUSY_SNAPSHOT', 'JOURNAL_BUSY'],
    ['SQLITE_LOCKED', 'JOURNAL_BUSY'],
    ['SQLITE_READONLY_RECOVERY', 'JOURNAL_BUSY'],
    ['SQLITE_CANTOPEN', 'JOURNAL_UNREADABLE'],
    ['SQLITE_IOERR_SHORT_READ', 'JOURNAL_UNREADABLE'],
    ['SQLITE_CORRUPT', 'JOURNAL_UNREADABLE'],
    ['SQLITE_CONSTRAINT_CHECK', 'UNKNOWN'],
    ['SQLITE_READONLY', 'UNKNOWN'],
  ] as const)('%s → %s', (code, name) => {
    expect(statsFailureOfCause(sqlite(code))).toBe(name)
  })

  it('the datasets disagreeing with themselves is DATA_INCOHERENT; anything else UNKNOWN', () => {
    expect(statsFailureOfCause(new DatasetIncoherent('no day row for x'))).toBe('DATA_INCOHERENT')
    expect(statsFailureOfCause(new Error('no day row for x'))).toBe('UNKNOWN')
    expect(statsFailureOfCause('a string')).toBe('UNKNOWN')
    expect(statsFailureOfCause(null)).toBe('UNKNOWN')
  })

  it('the page reads a name, the app’s own «internal error» as UNKNOWN, and anything else as a sentence to show', () => {
    expect(statsFailureOf('JOURNAL_BUSY')).toBe('JOURNAL_BUSY')
    expect(statsFailureOf('internal error')).toBe('UNKNOWN')
    expect(statsFailureOf('no trades dataset')).toBeNull()
  })
})
