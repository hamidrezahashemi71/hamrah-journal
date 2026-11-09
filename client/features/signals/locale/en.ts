/**
 * «سیگنال‌های امروز (سایه)» — SIG-A's shadow list beside the day (D-856) — `FARSI_COPY_REVIEW.md` §102, approved with the
 * plan (2026-10-31). Calm on purpose: a record of what the detector found, never an alert. Figures are Latin.
 */
const en = {
  title: 'Today’s signals (shadow)',
  close: 'Fold today’s signals',
  rail: 'Signals',
  empty: 'No signal yet today — the detector watches 10:30–15:10 broker time',
  oldConnector: 'Restart the MetaTrader connector once for signals',
  side: { LONG: 'Buy', SHORT: 'Sell' },
  context: { WITH: 'with the trend', RANGE: 'range', NONE: 'structure not set' },
  news: 'news ±15',
  /** The calendar could not be read for that half hour: not known — never shown as "no news". */
  newsUnknown: 'news unknown',
  /** The three levels, left to right in both languages — SIG-B's alert line names them the same way. */
  levels: (e1: string, sl: string, tp: string): string => `E1 ${e1} · SL ${sl} · TP ${tp}`,
  /** A row's tooltip: the signal bar's minute on the broker's clock — the minute on his MetaTrader chart. */
  brokerTime: (time: string): string => `Signal bar ${time} broker time`,
}

export default en
