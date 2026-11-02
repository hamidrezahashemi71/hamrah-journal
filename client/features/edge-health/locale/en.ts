/**
 * SIG-C's lines (D-889) — `FARSI_COPY_REVIEW.md` §107, **APPROVED by the owner, 2026-11-02**. Calm, read by scanning
 * (UI_DESIGN_SYSTEM §9 S5); figures Latin (UX rule 5); the money beside R where the figure is his execution (R5).
 */
const en = {
  /** The header: the declared candidate's newest week — the brief's «سلامت لبه ۶۰ روز: +9.8R · ۱۱ روز ترند · افت ۵.۱٪». */
  health: (days: number, r: string, trendDays: number, drawdown: string): string =>
    `Edge health, ${String(days)} days: ${r} · ${String(trendDays)} trend ${trendDays === 1 ? 'day' : 'days'} · drawdown ${drawdown}`,
  /** After it, the whole line greyed, under 8 trend days (the brief). */
  few: 'small sample',
  /** Under it, when that week holds a taken signal: his execution against the backtest's, money first (R5). */
  week: (money: string, currency: string, r: string, trades: number): string =>
    `Execution gap, last week: ${money} ${currency} · ${r} · ${String(trades)} ${trades === 1 ? 'trade' : 'trades'}`,
  /** On a #trade taken from a shadow signal: the backtest's walk of the same signal, and the gap. */
  trade: (entry: string, exit: string, outcome: string, r: string, money: string, currency: string): string =>
    `Backtest: entry ${entry} · exit ${exit} (${outcome}) — gap ${r} · ${money} ${currency}`,
  tradeUnfilled: (r: string, money: string, currency: string): string => `Backtest: not filled — gap ${r} · ${money} ${currency}`,
  outcome: { TARGET: 'target', STOP: 'stop', BE: 'breakeven', TIME: 'day end' },
}

export default en
