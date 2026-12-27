/**
 * **The plan folder, as its reader and its page speak of it** (SCAN-2, D-1270; the plan's §3B) — the bounds of one look, a file's
 * day by its name, and what `GET /api/scan/accounts/:id/inbox` answers.
 */

/** Entries of the folder, of any name: with more, a look reads nothing and the settings say so. */
export const INBOX_FOLDER_MAX = 500
/** New or changed files opened in one look; the rest wait for the next. */
export const INBOX_READS_A_LOOK = 20
/** A file refused while it is younger than this may still be being written: it is read again, and no row is made of it. */
export const INBOX_SETTLE_MS = 10_000
/** Ready plans the page is given; the others are counted. */
export const INBOX_ROWS = 3

/** The broker's day a plan file's name says: `plan-20261223-…` is 2026-12-23's. */
export const dayOfInboxFile = (name: string): string => `${name.slice(5, 9)}-${name.slice(9, 11)}-${name.slice(11, 13)}`

/** One file ready for its plan: its text as it is on disk now, and its first read's facts, from its row. */
export interface InboxReady {
  readonly file_name: string
  readonly text: string
  readonly age_seconds: number | null
  readonly seen_at: string
}

export interface InboxView {
  /** The folder door is open for this account now. Off: everything below is empty, and nothing was read. */
  readonly on: boolean
  /** The broker's clock was measured today; without it no file is read or offered. */
  readonly clock: boolean
  readonly too_full: boolean
  /** Today's files of this account, the refused ones with those no account was read from. */
  readonly counts: { readonly ready: number; readonly taken: number; readonly refused: number }
  /** The newest refused file of today and why. */
  readonly refused: { readonly file_name: string; readonly refusal: string } | null
  /** The newest ready ones, and how many more there are. */
  readonly ready: readonly InboxReady[]
  readonly more: number
}
