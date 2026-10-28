import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/**
 * SURVIVE-1's words (owner's brief of 2026-10-27 from Michael Toma; `FARSI_COPY_REVIEW.md` §89). The source of the shape:
 * `fa.ts` is checked against it. Figures arrive formatted, Latin, and are isolated here.
 */
const pct = (value: string): ReactNode => ltr(`${value} %`)

const words = {
  tomorrow: {
    question: 'Trade tomorrow?',
    yes: 'yes',
    atRisk: (limit: string, value: string): ReactNode => sentence('at risk: ', limit, ' reaches ', pct(value)),
    no: (limit: string): ReactNode => sentence('no: ', limit, ' is breached'),
    unknown: {
      'no-stop': 'unknown — a position has no stop',
      unpriced: 'unknown — a symbol the journal cannot price',
      'exit-cost': 'unknown — the cost of closing a position is not known',
      basis: 'unknown — the day’s start equity was not read',
      room: 'unknown — a prop limit’s room was not measured',
    },
    limit: { 'own-daily': 'your daily loss limit', 'prop-daily': 'the prop’s daily drawdown', 'prop-total': 'the prop’s total drawdown' },
    lastChance: 'breach = account over, no second chance',
    hint: 'If every open stop is hit now: your own daily limit, and the prop’s two ceilings. It only warns.',
  },
  rules: {
    title: 'Rule consistency',
    intro: 'Your own rules against your prop’s, from these settings alone. It only warns: nothing is blocked or corrected.',
    clean: 'Your rules and the prop’s agree.',
    strip: (n: string): string => `Rules: ${n} inconsistent`,
    stripHint: 'Settings → Account: your rules against your prop’s.',
    finding: {
      a: 'Prop rules incomplete — R30/R31 are silent',
      'b-loss': 'Your daily loss cap is not tighter than the prop’s',
      'b-budget': 'Your daily risk budget is not tighter than the prop’s',
      c: 'Risk per trade above the survival risk',
      d: 'A full pyramid goes past the prop’s floating limit',
      e: 'Broker day end is empty — the overnight position and the daily basis are unknown',
      f: 'The prop’s total trails while your own halving measures from the balance peak — different bases',
    },
    pair: (ours: string, theirs: string): ReactNode => sentence('yours ', pct(ours), ' · prop ', pct(theirs)),
    missing: (fields: string): string => `empty: ${fields}`,
    field: {
      prop_daily_dd_max_bp: 'daily drawdown', prop_total_dd_max_bp: 'total drawdown', prop_target_bp: 'profit target',
      prop_min_trading_days: 'least trading days', prop_total_dd_mode: 'total drawdown basis', daily_loss_max_bp: 'daily loss limit',
      budget_bp: 'daily risk budget', risk_pct_max_bp: 'risk per trade', max_adds: 'pyramid adds', rollover_minute: 'broker day end',
    },
    fix: 'Fix',
    inAccountEditor: (field: string): string => `${field} — in the account editor`,
    info: 'note',
  },
  survival: {
    capName: 'survival risk',
    label: (value: string, dd: string, safety: string, total: string): ReactNode =>
      sentence('Survival risk ', pct(value), ' (worst drawdown ', ltr(`${dd}R × ${safety}`), ' in ', pct(total), ')'),
    live: (value: string): string => `Survival risk ${value} %`,
    off: 'Survival risk: off until the worst drawdown and the total drawdown are both set.',
    above: (value: string): string => `Above the survival risk ${value} % — see Settings → Account.`,
  },
  settings: {
    worstDd: 'Strategy’s worst drawdown (R)',
    worstDdHint: 'From your backtest. Empty is off.',
    safety: 'Safety factor',
    safetyHint: 'The worst drawdown is sized for this many times over (1.5 by default).',
    chanceAgain: 'After a total-drawdown breach',
    chanceAgainOptions: { 0: 'No second chance', 1: 'A second chance' },
    setups: 'Setups this account trades',
    setupsHint: 'None ticked: any setup. A plan or trade outside the list is warned, never refused.',
  },
  setupOutside: 'Setup is not on this account’s list',
  /** The day review's two v11 rows (D-780): «فردا» at the day's entries, and «قوانین» as Settings stood at the review. */
  review: {
    tomorrow: 'Tomorrow, at entry',
    tomorrowLine: (yes: string, atRisk: string, no: string, unknown: string, unrecorded: string): ReactNode =>
      sentence('yes ', ltr(yes), ' · at risk ', ltr(atRisk), ' · no ', ltr(no), ' · unknown ', ltr(unknown), ' · not recorded ', ltr(unrecorded)),
    rules: 'Rules',
    rulesClean: 'consistent',
    rulesOpen: (n: string): string => `${n} inconsistent`,
    rulesUnread: 'not read',
  },
  /** The gate rows' marks, part of the copy as every gate row's is (`GateLine`). */
  mark: (gate: 'pass' | 'warn' | 'shut'): string => ({ pass: '✓ ', warn: '⚠ ', shut: '✖ ' })[gate],
}

export default words
