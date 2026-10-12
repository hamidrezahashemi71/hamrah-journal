import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'

/**
 * Copying a card and pasting it as a new one (UX-4, D-469 …) — `FARSI_COPY_REVIEW.md` §50. "Copy card", "Paste card"
 * and the "copied from" line are **the owner's choices (2026-10-12)**; the rest is proposed.
 */
const en = {
  /** The icon button on a card, by name. */
  copy: 'Copy card',
  /** The same button, while its card is the one waiting to be pasted. */
  copied: 'Copied — paste it on any day of any account',
  /** The control in the day's bar, shown while a card is waiting. */
  paste: 'Paste card',
  /** Its tooltip: which card it would paste, by its first line. */
  pasteTitle: (firstLine: string): string => `Paste card — “${firstLine}”`,
  pasting: 'Pasting…',
  /** The copied card was deleted, or the page was restored from a backup, before the paste. */
  gone: 'The copied card is no longer there, so nothing was pasted.',
  error: 'Could not paste the card.',
  /** The quiet line under a pasted card's text. The account is his own word; the day is a date. */
  from: (account: string, day: string): ReactNode => sentence('Copied from ', account, ' · ', ltr(day)),
}

export default en
