/**
 * **A new shadow signal, in the desktop window's words** (DESK-NOTIFY-1 part A, D-1136) — `FARSI_COPY_REVIEW.md` §150 rows 13–15,
 * APPROVED 2026-11-24. English is the source (O4). Line 1: his clock's minute (the box's own rule), the symbol and the plans'
 * side, «سایه»; line 2 on its own: §102's marks, Latin in both, at the symbol's decimals — so the figures keep their order in a
 * right-to-left window; the quiet line: the box's title and the signal bar's broker minute. Never a P&L, never a size.
 */
export interface SignalNoticeWords {
  readonly line: (time: string, symbol: string, side: string) => string
  readonly prices: (e1: string, sl: string, tp: string) => string
  readonly quiet: (brokerTime: string) => string
  readonly side: { readonly LONG: string; readonly SHORT: string }
}

const prices = (e1: string, sl: string, tp: string): string => `E1 ${e1} · SL ${sl} · TP ${tp}`

export const SIGNAL_NOTICE_WORDS: Readonly<Record<'fa' | 'en', SignalNoticeWords>> = {
  en: {
    line: (time, symbol, side) => `${time} · ${symbol} ${side} · shadow`,
    prices,
    quiet: (brokerTime) => `Today’s signals (shadow) · candle ${brokerTime} broker`,
    side: { LONG: 'buy', SHORT: 'sell' },
  },
  fa: {
    line: (time, symbol, side) => `${time} · ${symbol} ${side} · سایه`,
    prices,
    quiet: (brokerTime) => `سیگنال‌های امروز (سایه) · کندل ${brokerTime} بروکر`,
    side: { LONG: 'خرید', SHORT: 'فروش' },
  },
}
