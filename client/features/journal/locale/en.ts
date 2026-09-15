import type { ReactNode } from 'react'

/**
 * The month page, its header and the day strip — `FARSI_COPY_REVIEW.md` §1. Byte-identical to what the
 * components said before 12b-2: the English e2e suite selects by these strings.
 *
 * Month and day labels are not here. They stay Latin in both languages (R2, D-161), so `monthLabel` and
 * `shortDayLabel` in `month.ts` serve both, and the sentences below take the label as a figure.
 */
const en = {
  toolbar: {
    positionSize: 'Position size',
    accounts: 'Accounts',
  },
  header: {
    previousMonth: 'Previous month',
    nextMonth: 'Next month',
    today: 'Today',
    balance: 'Balance',
    unavailable: 'Unavailable',
  },
  days: {
    label: 'Days',
    /** A tab's accessible name: "9 Sep, 1 card". */
    tab: (day: string, count: number): string => `${day}, ${count === 1 ? '1 card' : `${String(count)} cards`}`,
  },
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
