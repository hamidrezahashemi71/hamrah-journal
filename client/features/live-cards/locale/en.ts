/** A #live's own lines (LIVE-1) — `FARSI_COPY_REVIEW.md` §110, APPROVED 2026-11-03. */
const words = {
  /** P5: made by the journal, not yet touched by him. */
  draft: 'Draft',
  draftHint: 'Made from your edit of the open trade; it stays a draft until you edit it.',
  /** A #live filed on another day than its trade — a position held overnight. */
  tradeOf: (day: string, time: string) => `Of the trade of ${day} ${time}`,
}

export default words
