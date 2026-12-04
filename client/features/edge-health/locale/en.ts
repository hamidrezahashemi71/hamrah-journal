import type { ReactNode } from 'react'

import type { Pair } from '../pairs.ts'

/**
 * SIG-C's lines (D-889) — `FARSI_COPY_REVIEW.md` §107, **APPROVED by the owner, 2026-11-02**. Calm, read by scanning
 * (UI_DESIGN_SYSTEM §9 S5); figures Latin (UX rule 5); the money beside R where the figure is his execution (R5).
 * The header's two lines are pairs (GUARD-BOX-1 C1, D-1139): §107's words, each figure with its name, a gap for « · ».
 */
const en = {
  /** The header: the declared candidate's newest week — the brief's «سلامت لبه ۶۰ روز: +9.8R · ۱۱ روز ترند · افت ۵.۱٪». */
  health: (days: number, r: string, trendDays: number, drawdown: string): Pair[] => [
    { name: `Edge health, ${String(days)} days:`, figure: r, order: 'name-first' },
    { name: `trend ${trendDays === 1 ? 'day' : 'days'}`, figure: String(trendDays), order: 'figure-first' },
    { name: 'drawdown', figure: drawdown, order: 'name-first' },
  ],
  /** After it, the whole line greyed, under 8 trend days (the brief). */
  few: 'small sample',
  /** Under it, when that week holds a taken signal: his execution against the backtest's, money first (R5). */
  week: (money: string, currency: string, r: string, trades: number): Pair[] => [
    { name: 'Execution gap, last week:', figure: `${money} ${currency}`, order: 'name-first' },
    { name: '', figure: r, order: 'name-first' },
    { name: trades === 1 ? 'trade' : 'trades', figure: String(trades), order: 'figure-first' },
  ],
  /** On a #trade taken from a shadow signal: the backtest's walk of the same signal, and the gap. */
  trade: (entry: string, exit: string, outcome: string, r: string, money: string, currency: string): ReactNode =>
    `Backtest: entry ${entry} · exit ${exit} (${outcome}) — gap ${r} · ${money} ${currency}`,
  tradeUnfilled: (r: string, money: string, currency: string): ReactNode => `Backtest: not filled — gap ${r} · ${money} ${currency}`,
  outcome: { TARGET: 'target', STOP: 'stop', BE: 'breakeven', TIME: 'day end' },
}

export default en
