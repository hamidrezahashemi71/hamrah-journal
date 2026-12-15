import type { ReactNode } from 'react'

/** The trades that closed on a day — a tab's tooltip, after the date, and its accessible name (D-573). */
const trades = (closed: number): string => (closed === 0 ? 'No trades' : closed === 1 ? '1 trade' : `${String(closed)} trades`)

/**
 * The month page, its header and the day strip — `FARSI_COPY_REVIEW.md` §1. Byte-identical to what the
 * components said before 12b-2: the English e2e suite selects by these strings.
 *
 * Month and day labels are not here. They stay Latin in both languages (R2, D-161), so `monthLabel` and
 * `shortDayLabel` in `month.ts` serve both, and the sentences below take the label as a figure.
 */
const en = {
  toolbar: {
    accounts: 'Accounts',
  },
  header: {
    previousMonth: 'Previous month',
    nextMonth: 'Next month',
    today: 'Today',
    balance: 'Balance',
    unavailable: 'Unavailable',
    /** The tile's figures (HEADER-1, D-558, §62). */
    change: 'Change since the start, deposits and withdrawals left out',
    start: 'Started at',
    /** The header's two histories (FIELD-1F, D-614) — §73, PROPOSED. */
    contextHistory: 'Structure history',
    moodHistory: 'Mood',
    all: (count: number): string => `All (${String(count)})`,
    allContext: (day: string): string => `Every structure change — ${day}`,
    allMood: (day: string): string => `Every mood change — ${day}`,
    /** The tile's eye (FIELD-1A, D-576) — §68, **APPROVED 2026-10-18**. */
    hideBalance: 'Hide balance',
    showBalance: 'Show balance',
  },
  days: {
    label: 'Days',
    /** A tab's accessible name: "9 Sep, 1 trade" — the trades that closed on the day (D-573). */
    tab: (day: string, closed: number): string => `${day}, ${trades(closed)}`,
    /** A tab's tooltip, after the date (§68). */
    trades,
    /** A Saturday or a Sunday's tooltip, a line of its own (FIELD-2, §75). */
    marketClosed: 'Market closed',
    /** A cell's own text: its weekday, two letters (UX-14 item 1, his ruling Q2 = A; §175 row 1). The date is in its tooltip. */
    weekdays: { sunday: 'Su', monday: 'Mo', tuesday: 'Tu', wednesday: 'We', thursday: 'Th', friday: 'Fr', saturday: 'Sa' },
  },
  /**
   * The daily loss limit (14, D-205). Figures arrive formatted. Today is advice, before the next trade; a past day
   * is a mark, like a trade's (D-140).
   */
  dayLimit: {
    under: (loss: string, limit: string): ReactNode => `Down ${loss} today. Your daily limit is ${limit}.`,
    reached: (loss: string, limit: string): ReactNode =>
      `Down ${loss} today — at or past your ${limit} daily limit. Your rule says stop for today.`,
    past: (loss: string, limit: string): ReactNode => `down ${loss} · over ${limit} daily max`,
  },
  /**
   * The day's trades beside its results (14f, D-221) — a count, never a warning. It must not say "today" or
   * "daily": `e2e/daily-limit.spec.ts` reads a past day's panel for those words.
   */
  tally: (trades: number, results: number): ReactNode =>
    `${String(trades)} ${trades === 1 ? 'trade' : 'trades'} · ${String(results)} ${results === 1 ? 'result' : 'results'}`,
  page: {
    emptyMonth: (month: string): ReactNode => `Nothing logged in ${month} yet. Pick a day to start.`,
    monthCount: (total: number): ReactNode => `${String(total)} cards this month. Pick a day.`,
    emptyDay: 'Nothing logged on this day yet. Start with a card.',
  },
  unavailable: {
    title: 'Could not open this account',
  },
}

export default en
