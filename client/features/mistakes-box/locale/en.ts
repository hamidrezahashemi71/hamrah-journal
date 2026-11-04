/**
 * The day's mistakes box (SMB7-A, D-928) — `FARSI_COPY_REVIEW.md` §113, APPROVED 2026-11-04. A tag's words are the trade review's
 * (`cards/kinds/trade/review/locale`), so the box and the card never name a mistake differently.
 */
const en = {
  title: 'This day’s mistakes',
  close: 'Fold this day’s mistakes',
  rail: (count: number): string => `This day’s mistakes — ${String(count)}. Press to open.`,
  goTo: (time: string): string => `Go to the trade of ${time}`,
  side: { LONG: 'Buy', SHORT: 'Sell' },
}

export default en
