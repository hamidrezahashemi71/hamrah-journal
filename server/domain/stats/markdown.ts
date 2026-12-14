import { formatScaled } from '../../../shared/price.ts'
import { AFTER_CLOSE, type Cell, type StatsReport } from '../../../shared/schemas/stats.ts'
import { blocksMarkdown } from './markdown-blocks.ts'
import { amountCells, HUNDREDTHS, moneyR, pct, plain } from './markdown-text.ts'

/** The account as `day.md` names it — the name without the login, and the login masked to its last four (D-542). */
export interface StatsHeading {
  readonly accountName: string
  readonly maskedLogin: string | null
}

/** A cell's value as the file says it: the dataset's own, «not said», and in words the play named after the close (D-1188). */
const keyText = ({ dimension, key }: Cell): string => (key === null ? 'not said' : dimension === 'setup' && key === AFTER_CLOSE ? 'named after the close' : key)

const cellRow = (cell: Cell, currency: string): string => `| ${cell.dimension} | ${keyText(cell)} | ${amountCells(cell.amount, currency)} |`

function execution(report: StatsReport): string[] {
  const { execution: e } = report
  const reasons = e.exits.by_reason.map((one) => `${one.reason} ${String(one.n)}`).join(' · ')
  return [
    '## Plan execution (اجرای پلن)',
    '',
    `- Trades: ${String(e.trades_n)} (${String(report.open_n)} open); from a plan: ${String(e.from_plan_n)} of ${String(e.trades_n)}`,
    `- Followed the plan: yes ${String(e.adherence.yes)} · partly ${String(e.adherence.partly)} · no ${String(e.adherence.no)} · not answered ${String(e.adherence.unanswered)}`,
    `- Closes: ${String(e.exits.closes_n)} — by his rule ${String(e.exits.by_plan_n)} · other ${String(e.exits.other_n)} · reason not read ${String(e.exits.unread_n)}${reasons === '' ? '' : ` (${reasons})`}`,
    `- Entered despite a panel warning: ${String(e.gated_n)} of ${String(e.trades_n)} trades (${String(e.gate_rows_n)} rows)`,
    `- Mistake tags: ${String(e.mistakes_n)} · ${e.mistakes_per_trade_hundredths === null ? '—' : formatScaled(e.mistakes_per_trade_hundredths, HUNDREDTHS)} per trade`,
    `- Setup outside the account's list: ${String(e.setup_outside_n)} of ${String(e.setup_known_n)} read`,
    '',
  ]
}

function table(title: string, cells: readonly Cell[], currency: string): string[] {
  if (cells.length === 0) return [`## ${title}`, '', 'None.', '']
  return [`## ${title}`, '', '| dimension | value | n | net · R | per trade |', '|---|---|---|---|---|', ...cells.map((cell) => cellRow(cell, currency)), '']
}

function equity(report: StatsReport): string[] {
  const { equity: q, currency } = report
  const pf = q.profit_factor
  return [
    '## Equity',
    '',
    `- Profit factor: ${pf.hundredths === null ? 'no loss to divide by' : formatScaled(pf.hundredths, HUNDREDTHS)} (n ${String(pf.n)}; gross win ${plain(pf.gross_win_minor, currency)}, gross loss ${plain(pf.gross_loss_minor, currency)})`,
    q.max_drawdown === null ? '- Max drawdown: none' : `- Max drawdown: ${moneyR(q.max_drawdown.fall, currency)} · ${pct(q.max_drawdown.bp)} of the balance at the peak · ${String(q.max_drawdown.n)} trades, ${q.max_drawdown.from_day} → ${q.max_drawdown.to_day}`,
    q.losing_streak === null ? '- Longest losing streak: none' : `- Longest losing streak: ${String(q.losing_streak.n)} trades · ${moneyR(q.losing_streak.total, currency)}`,
    q.worst_day === null ? '- Worst day: none' : `- Worst day: ${q.worst_day.day} · ${moneyR(q.worst_day.total, currency)}`,
    '',
    `| day | balance | lowest equity (from MAE) | peak | R31 floor | R30 floor |`,
    '|---|---|---|---|---|---|',
    ...q.points.map((point) => {
      const low = point.equity_low_minor === null ? 'not known' : `${plain(point.equity_low_minor, currency)}${point.bound ? ' (worst case of overlapping positions)' : ''}`
      const floor = (minor: number | null): string => (minor === null ? '—' : plain(minor, currency))
      return `| ${point.day} | ${plain(point.balance_minor, currency)} | ${low} | ${plain(point.peak_minor, currency)} | ${floor(point.r31_floor_minor)} | ${floor(point.r30_floor_minor)} |`
    }),
    '',
  ]
}

/**
 * **`stats.md` — the weekly AI export's statistics** (the brief's no-terminal amendment; D-899): the page's own report,
 * «اجرای پلن» first and STATS-1B's six blocks right after it (the brief), in English as `day.md` is. Money leads every R
 * (R5); a cell under five trades is named with its n and no figure. No recommendation is written: there are labels and
 * figures, nothing else.
 */
export function statsMarkdown(report: StatsReport, heading: StatsHeading): string {
  const { currency } = report
  const who = `${heading.accountName}${heading.maskedLogin === null ? '' : ` (MetaTrader account ${heading.maskedLogin})`}`
  return [
    `# Statistics ${report.from} → ${report.to} — ${who}`,
    '',
    `Mode ${report.mode}${report.actor === 'MECHANICAL' ? ', the mechanical player' : ''} · ${String(report.closed_n)} closed trades · money in ${currency}. Every figure is computed from the analytics views (ANALYTICS-1); money is the measure of record and R stands beside it (RESEARCH_RULES R5). n is closed trades.`,
    '',
    ...execution(report),
    ...blocksMarkdown(report),
    ...table('What works (n ≥ 5, most money first)', report.works, currency),
    ...table('What cost (n ≥ 5, most lost first)', report.costs, currency),
    '## Mistakes',
    '',
    '| tag | n | net · R | per trade |',
    '|---|---|---|---|',
    ...report.mistakes.map((row) => `| ${row.tag} | ${amountCells(row.amount, currency)} |`),
    '',
    '## Small samples (n < 5 — n only, no figure)',
    '',
    ...(report.small.length === 0 ? ['None.'] : report.small.map((cell) => `- ${cell.dimension} ${keyText(cell)}: n ${String(cell.amount.n)}`)),
    '',
    ...equity(report),
    '## Missed setups',
    '',
    `- Marked missed: ${String(report.missed.n)} — would have reached the target ${String(report.missed.target)} · the stop ${String(report.missed.stop)} · neither ${String(report.missed.neither)} · ambiguous ${String(report.missed.ambiguous)} · not read ${String(report.missed.unread)}`,
    '',
  ].join('\n')
}
