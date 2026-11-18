import type { TradeLine } from '../../../shared/schemas/stats-layout.ts'

/**
 * **The day a row's money belongs to, for the balance's veil** (UX-10B item 7, D-1018): the later of the day the trade is
 * filed under and the day its last close is. A trade opened yesterday and closed today moved today's balance, so its
 * money stays behind today's veil — the card's own rule (`OutcomeLine`).
 */
export const veilDayOf = (row: Pick<TradeLine, 'journal_day' | 'closed_day'>): string =>
  row.closed_day !== null && row.closed_day > row.journal_day ? row.closed_day : row.journal_day
