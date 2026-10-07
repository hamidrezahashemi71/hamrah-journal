import { createElement, type ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { JournalCounts } from '../api.ts'

/**
 * Backup and restore — `FARSI_COPY_REVIEW.md` §11. Byte-identical to what the panel and the dialog said before
 * 12b-3. The counts used to be `labels.ts`' `describe`; they are language, so they live here now.
 *
 * The folder names arrive as elements, because they are paths and the component styles them.
 */

/** "1 card" / "2 cards" / "no cards" — the counts are the point, so they read as language. */
function describe(count: number, noun: string): string {
  if (count === 0) return `no ${noun}s`
  return `${String(count)} ${noun}${count === 1 ? '' : 's'}`
}

const list = (counts: JournalCounts): string =>
  `${describe(counts.accounts, 'account')}, ${describe(counts.cards, 'card')}, ${describe(counts.images, 'screenshot')}`

const en = {
  title: 'Backup',
  now: 'Back up now',
  saving: 'Backing up…',
  restore: 'Restore',
  checking: 'Checking for a backup…',
  none: 'No backup yet.',
  /** "12 Sep at 14:30", one left-to-right run, so a right-to-left page cannot move `12` behind `Sep` (D-155). */
  takenAt: (day: string, clock: string): ReactNode => ltr(`${day} at ${clock}`),
  last: (at: ReactNode, counts: JournalCounts): ReactNode => sentence('Last backup ', at, ` — ${list(counts)}.`),
  note: (backups: ReactNode, data: ReactNode): ReactNode =>
    sentence(
      'Backups are kept in ',
      backups,
      '. That protects you from a mistake in the app, not from losing the drive — for that, copy the whole ',
      data,
      ' folder somewhere else.',
    ),
  /** 14d — the automatic backup, said where he can look and nowhere that interrupts (D-212). */
  daily: (at: ReactNode, kept: number): ReactNode =>
    sentence('Automatic backup with the first change of each day — last ', at, `. The ${String(kept)} most recent are kept.`),
  dailyNone: (kept: number): string =>
    `Automatic backup with the first change of each day — none yet. The ${String(kept)} most recent are kept.`,
  /** The server's reason follows in its own left-to-right span — it stays English (D-159). */
  dailyFailed: (at: ReactNode): ReactNode =>
    sentence('The automatic backup on ', at, ' did not complete. Your entries are saved; press Back up now to try again.'),
  list: 'Backups to restore from',
  automatic: 'Automatic',
  manual: 'Manual',
  damaged: 'Cannot be read',
  saved: (counts: JournalCounts): string =>
    `Saved ${describe(counts.accounts, 'account')}, ${describe(counts.cards, 'card')} and ${describe(counts.images, 'screenshot')}.`,
  /**
   * **A press that found nothing to save** (21C) — `FARSI_COPY_REVIEW.md` §26, **proposed**.
   *
   * It names the time, so the answer is a fact about his journal rather than a refusal: the backup he was
   * about to take already exists. Said where `saved` is said, in the same quiet line.
   */
  unchanged: (at: ReactNode): ReactNode =>
    sentence('Nothing has changed since the backup taken ', at, ' — no new copy was needed.'),
  writeError: 'Could not write the backup.',
  checkError: 'Could not check for a backup:',
  restoreDialog: {
    title: (at: ReactNode): ReactNode => sentence('Restore the backup from ', at, '?'),
    replaces: (): ReactNode => sentence('This ', createElement('strong', null, 'replaces everything'), ' in the journal.'),
    deletedNow: 'Deleted now',
    putBack: 'Put back',
    counts: (counts: JournalCounts): string => list(counts),
    note: (path: ReactNode): ReactNode => sentence('A copy of the journal as it is now is saved first, in ', path, '.'),
    confirm: 'Replace the journal',
    restoring: 'Restoring…',
    error: 'Could not restore the backup.',
  },
  /** 14g §6 — what the data folder weighs and how many deleted cards it keeps, so he can look instead of wonder. */
  storage: (size: string, deleted: number): ReactNode =>
    sentence(
      'The data folder holds ', ltr(size), '; ',
      deleted === 0 ? 'no deleted cards are kept.' : sentence(ltr(String(deleted)), ` deleted card${deleted === 1 ? ' is' : 's are'} kept.`),
    ),
}

export default en
