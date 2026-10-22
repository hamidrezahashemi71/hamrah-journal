import type { ReactNode } from 'react'

/**
 * **The prop firm's own ceilings, in words** (PROP-2, `FARSI_COPY_REVIEW.md` §80). A part of the live guard's locale
 * (`en.ts` holds it as `ceiling`), in a file of its own as PROP-1's `prop-en.ts` is. Every figure arrives formatted and
 * Latin: a percentage as its digits alone.
 */
const ceiling = {
  /** R30, by the state it moved to (D-676); its frozen start equity is a quiet row of its own. */
  R30: {
    l2: (pct: string, limit: string): ReactNode => `Prop daily drawdown reached 60% of its limit: ${pct}% of ${limit}%.`,
    l3: (pct: string, limit: string): ReactNode => `Prop daily drawdown reached 80% of its limit: ${pct}% of ${limit}%.`,
    breach: (pct: string, limit: string): ReactNode => `Prop daily drawdown BREACHED: ${pct}% of ${limit}%.`,
    ok: (pct: string, limit: string): ReactNode => `Prop daily drawdown is back to normal: ${pct}% of ${limit}%.`,
    unknown: 'Prop daily drawdown is unknown — a position was open at the broker’s midnight and its equity then was not read.',
    basis: (money: string): ReactNode => `Prop daily drawdown measured from the equity at the broker’s midnight: ${money}.`,
  },
  /** R31, by the state it moved to. */
  R31: {
    l2: (pct: string, limit: string): ReactNode => `Prop total drawdown reached 60% of its limit: ${pct}% of ${limit}%.`,
    l3: (pct: string, limit: string): ReactNode => `Prop total drawdown reached 80% of its limit: ${pct}% of ${limit}%.`,
    breach: (pct: string, limit: string): ReactNode => `Prop total drawdown BREACHED: ${pct}% of ${limit}%.`,
    ok: (pct: string, limit: string): ReactNode => `Prop total drawdown is back to normal: ${pct}% of ${limit}%.`,
  },
  /** After R15's sentence: the ceilings in force that day. */
  dailyLimit: (limit: string, basis: string): string => `daily drawdown limit ${limit}% (${basis})`,
  totalLimit: (limit: string, mode: string): string => `total drawdown limit ${limit}% (${mode})`,
  basis: { equity_sod: 'of the equity at the broker’s midnight', balance_sod: 'of the day’s start balance' },
  mode: { static: 'of the initial balance', trailing: 'of the balance peak' },
  /** The strip's line (D-676), after PROP-1's. */
  strip: {
    daily: (pct: string, limit: string): ReactNode => `Daily drawdown ${pct}% of ${limit}%`,
    dailyUnknown: 'Daily drawdown unknown',
    total: (pct: string, limit: string): ReactNode => `total drawdown ${pct}% of ${limit}%`,
    hint: 'The prop firm’s own ceilings — your own budget fires first. Daily: from the broker’s midnight. Total: below its base.',
  },
  /** «قوانین پراپ»'s second half, under Settings → «حساب». */
  settings: {
    dailyDd: 'Max daily drawdown (%)',
    dailyDdHint: 'Equity below the day’s start — warned at 60% and 80% of it, and at 100%.',
    dailyBasis: 'Daily drawdown of',
    dailyBasisOptions: { equity_sod: 'the equity at the broker’s midnight', balance_sod: 'the balance at the start of the broker’s day' },
    totalDd: 'Max total drawdown (%)',
    totalDdHint: 'Equity below its base — warned at 60% and 80% of it, and at 100%.',
    totalMode: 'Total drawdown of',
    totalModeOptions: { static: 'the initial balance (static)', trailing: 'the balance peak (trailing)' },
    phase: 'Challenge phase',
    phaseOptions: { none: 'No challenge', '1': 'Phase 1', '2': 'Phase 2', funded: 'Funded' },
    target: 'Profit target (%)',
    targetHint: 'Of the initial balance.',
    minDays: 'Min trading days',
    minDaysHint: 'Broker days with at least one closed position.',
    minDaysError: 'Enter a whole number of days from 1 to 365 — or leave it empty.',
    save: 'Save prop rules',
    saving: 'Saving…',
    saved: 'Saved.',
    saveError: 'Not saved — try again.',
    loadError: 'The prop rules could not be read.',
  },
}

export default ceiling
