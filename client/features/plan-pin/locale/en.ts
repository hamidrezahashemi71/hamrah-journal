/**
 * **The plans panel** (PIN-1, D-1005) — `FARSI_COPY_REVIEW.md` §127, APPROVED 2026-11-20. The figure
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
  approximate: 'Approximate figures — nothing to copy.',
  /** The open plans could not be read: no number is shown, so a stale one cannot be pasted. */
  readFailed: 'The plans could not be read — nothing to copy until they are read again.',
  /** Beside the side, on a plan MetaTrader already holds (his Q3). */
  inMt5: 'In MetaTrader',
  /**
   * PANEL-2 (his Q2 = A of 2026-11-30): the one chart icon in the panel's head that shows or hides every plan's line
   * switches — its name, and its tooltip's second line by its state. `FARSI_COPY_REVIEW.md` §158 rows 1–3, APPROVED 2026-12-03.
   */
  lines: 'Lines on the chart',
  linesShown: 'Shown under each plan — press to hide them',
  linesHidden: 'Hidden — press to show them under each plan',
  /** A toast in the journal, where the press was: the browser refused the window. Its reason is the browser's. */
  openFailed: (why: string): string => `The panel did not open: ${why}`,
}

export default en
