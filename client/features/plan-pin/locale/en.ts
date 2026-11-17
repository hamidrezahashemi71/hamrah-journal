/**
 * **The plans panel** (PIN-1, D-1005) — `FARSI_COPY_REVIEW.md` §127, PROPOSED for the owner's ruling. The figure
 * captions, the side, «کپی شد» and the failure sentence are the card's own approved words (`RISK_WORDS`), and the play's
 * «بدون پلی» is `PLAYS_WORDS`' — none of them is repeated here.
 */
const en = {
  /** The day view's toolbar, between «محاسبهٔ حجم» and «حساب‌ها». */
  button: 'Plans panel',
  /** The panel's first line, before the account's name — and the window's title. */
  heading: 'Open plans',
  none: 'No open plan.',
  /** A plan with no entry, stop or target typed: its figures are words in its text (a prep plan before its trigger). */
  approximate: "Approximate figures only, in the plan's text — nothing to copy.",
  /** The open plans could not be read: no number is shown, so a stale one cannot be pasted. */
  readFailed: 'The plans could not be read — nothing to copy until they are read again.',
  /** Beside the side, on a plan MetaTrader already holds (his Q3). */
  inMt5: 'In MetaTrader',
  /** A figure's caption after a refused copy; the approved sentence says why, under the list. */
  notCopied: 'Not copied',
  /** A toast in the journal, where the press was: the browser refused the window. Its reason is the browser's. */
  openFailed: (why: string): string => `The panel did not open: ${why}`,
}

export default en
