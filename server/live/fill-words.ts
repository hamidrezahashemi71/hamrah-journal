/**
 * **A plan's fill, in the desktop window's words** (DESK-NOTIFY-1 part B, D-1098) — `FARSI_COPY_REVIEW.md` §150 rows 17
 * and 18, APPROVED 2026-11-24 (row 18 = §148 row 4). English is the source (O4). The side is the plans' own words. No money,
 * no price: a fill is a fact about his own order.
 */
export interface FillWords {
  readonly filled: string
  readonly side: { readonly LONG: string; readonly SHORT: string }
  /** The quiet line: the deal's broker minute. */
  readonly brokerTime: (time: string) => string
}

export const FILL_WORDS: Readonly<Record<'fa' | 'en', FillWords>> = {
  en: { filled: 'filled', side: { LONG: 'buy', SHORT: 'sell' }, brokerTime: (time) => `${time} broker time` },
  fa: { filled: 'پر شد', side: { LONG: 'خرید', SHORT: 'فروش' }, brokerTime: (time) => `${time} بروکر` },
}
