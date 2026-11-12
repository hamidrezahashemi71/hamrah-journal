/**
 * **Why the statistics could not be read, by name** (UX-8 B3, the owner's report of 2026-11-04, D-981). The page said
 * «آمار خوانده نشد: internal error» — English, and nothing he or a session could act on — and the server log held no
 * trace. Now the stats route answers one of these names and writes the cause to its log; the page says the name in his
 * language (C3).
 *
 *   JOURNAL_BUSY        the read-only connection met the journal locked or busy (SQLITE_BUSY / LOCKED) — a moment's
 *                       state: reading again is the remedy
 *   JOURNAL_UNREADABLE  the journal's file could not be opened or read (SQLITE_CANTOPEN / IOERR)
 *   DATA_INCOHERENT     the analytics datasets disagree with themselves (a day with no row, two populations that
 *                       differ, a value that is not what its column holds) — a defect, named in the log
 *   UNKNOWN             anything else the server did not recognise; the log has its stack
 */
export const STATS_FAILURES = ['JOURNAL_BUSY', 'JOURNAL_UNREADABLE', 'DATA_INCOHERENT', 'UNKNOWN'] as const
export type StatsFailure = (typeof STATS_FAILURES)[number]

/**
 * The name an answer's `error` carries — the app's own «internal error» (any other route's 500) read as UNKNOWN — or
 * null when the text is not a name: a refusal already phrased (409), a network failure, which the page shows as is.
 */
export function statsFailureOf(error: string): StatsFailure | null {
  if ((STATS_FAILURES as readonly string[]).includes(error)) return error as StatsFailure
  return error === 'internal error' ? 'UNKNOWN' : null
}
