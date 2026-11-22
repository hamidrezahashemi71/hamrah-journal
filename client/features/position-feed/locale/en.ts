/**
 * The position feed beside the day (FIELD-1G) — `FARSI_COPY_REVIEW.md` §74, **APPROVED** by the owner, 2026-10-19. «نگهبان خاموش
 * است — بدون به‌روزرسانی» and «قدیمی‌تر (N)» are the owner's words («فقط امروز» went with the box off today, UX-11 item 30); the step words («قفل», «گشاد شد», «کمتر شد») are
 * the #trade history's own (§67). Times, #NN, prices and lots stay Latin.
 */
const en = {
  title: 'Position events',
  /** The rail, folded: its button's name and tooltip. */
  open: (count: number): string => `Position events — ${String(count)} today. Press to open.`,
  close: 'Fold the position events',
  guardOff: 'Guard off — not updating',
  empty: 'No MetaTrader event on today’s trades yet.',
  older: (count: number): string => `Older (${String(count)})`,
  fewer: 'Fewer',
  /** A line's tooltip: where a press goes. */
  goTo: (number: string): string => `Go to ${number}`,
  side: { LONG: 'Buy', SHORT: 'Sell' },
  /** A partial close, «Close 1.00 of 2.00»: the volume closed, then the volume it was closed from (§74 Q2). */
  partial: 'Close',
  partialOf: 'of',
  /** A fill, «Buy 2.00 at 4394.12» (§74 Q3). */
  at: 'at',
  closed: 'Closed',
  /** A closing deal whose volume is not known yet: neither a partial nor a close is claimed. */
  exit: 'Exit',
  level: { SL: 'SL', TP: 'TP' },
}

export default en
