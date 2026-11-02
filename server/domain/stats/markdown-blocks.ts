import { formatScaled } from '../../../shared/price.ts'
import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { PROCESS_CELLS, type BreakoutCell, type ProcessCell, type SkillComponentFigure, type SkillMonth } from '../../../shared/schemas/stats-blocks.ts'
import { STATS_MIN_N } from '../../../shared/schemas/stats-figures.ts'
import { amountCells, HUNDREDTHS, moneyR, pct } from './markdown-text.ts'

/** The 2×2's cells as `stats.md` names them — the two captions his, in his words (amendment C). */
const CELL_NAMES: Record<ProcessCell, string> = {
  RIGHT_WON: 'process right · won',
  RIGHT_LOST: 'process right · lost — «زیان با فرایند درست = داده»',
  BROKEN_WON: 'process broken · won — «سود با فرایند شکسته = خطر»',
  BROKEN_LOST: 'process broken · lost',
}

function process(report: StatsReport): string[] {
  const { currency } = report
  const lists = PROCESS_CELLS.flatMap((cell) => {
    const { amount, trades } = report.process[cell]
    const small = amount.n < STATS_MIN_N
    return trades.length === 0 ? [] : [`- ${cell}: ${trades.map((trade) => `${trade.journal_day} ${trade.occurred_at.slice(11, 16)}${small ? '' : ` ${moneyR(trade.figure, currency)}`}`).join('; ')}`]
  })
  return [
    '## Process × outcome (Jeff’s 2×2)',
    '',
    '| cell | n | net · R | per trade |',
    '|---|---|---|---|',
    ...PROCESS_CELLS.map((cell) => `| ${CELL_NAMES[cell]} | ${amountCells(report.process[cell].amount, currency)} |`),
    '',
    ...lists,
    ...(lists.length === 0 ? [] : ['']),
  ]
}

const part = (one: SkillComponentFigure): string => `${one.id} ${one.value_bp === null ? 'not measured' : one.n < STATS_MIN_N ? 'small sample' : pct(one.value_bp)} (n ${String(one.n)})`

function skills(months: readonly SkillMonth[]): string[] {
  if (months.length === 0) return ['## Skill scores (monthly, 0–100)', '', 'None in this range.', '']
  const tile = (month: SkillMonth, index: number): string => {
    const one = month.tiles[index]
    if (one === undefined) return '—'
    return `${one.score === null ? 'small sample' : String(one.score)} (n ${String(one.n)})${one.lowest ? ' lowest' : ''}`
  }
  return [
    `## Skill scores (monthly, 0–100; each the mean of its parts with n ≥ ${String(STATS_MIN_N)})`,
    '',
    '| month | IDEA | EXECUTION | PERFORMANCE |',
    '|---|---|---|---|',
    ...months.map((month) => `| ${month.month} | ${tile(month, 0)} | ${tile(month, 1)} | ${tile(month, 2)} |`),
    '',
    ...months.flatMap((month) => [
      `- ${month.month}: ${month.tiles.map((one) => `${one.skill} — ${one.components.map(part).join(' · ')}`).join('; ')}`,
      `  median entry distance from the plan’s level: ${month.entry_distance.median_atr_hundredths === null ? 'not known' : `${formatScaled(month.entry_distance.median_atr_hundredths, HUNDREDTHS)} × ATR`} (n ${String(month.entry_distance.n)})`,
    ]),
    '',
  ]
}

function breakouts(report: StatsReport): string[] {
  const { breakouts: b, currency } = report
  const row = (cell: BreakoutCell): string => {
    const follow = cell.triggered_n < STATS_MIN_N ? 'small sample' : `${String(cell.followed_n)} · ${pct(cell.follow_bp)}`
    return `| ${cell.dimension} | ${cell.key ?? 'not known'} | ${String(cell.triggered_n)} | ${follow} | ${amountCells(cell.taken, currency)} |`
  }
  return [
    '## Breakout anticipation (پیش‌بینی بریک‌اوت — every stamped plan, taken or not)',
    '',
    `- Plans stamped: ${String(b.stamped_n)} · no trigger: ${String(b.no_trigger_n)}`,
    '',
    ...(b.cells.length === 0 ? ['None triggered in this range.'] : ['| figure | bucket | triggered | followed · rate | taken trades n | net · R | per trade |', '|---|---|---|---|---|---|---|', ...b.cells.map(row)]),
    '',
  ]
}

function capture(report: StatsReport): string[] {
  const { capture: c, currency } = report
  const figures = c.n < STATS_MIN_N
    ? [`- Trades with an excursion reading: ${String(c.n)} — small sample`]
    : [
        `- Trades with an excursion reading: ${String(c.n)}; median capture: ${c.capture_n < STATS_MIN_N || c.median_capture_hundredths === null ? 'small sample' : `${formatScaled(c.median_capture_hundredths, HUNDREDTHS)} %`} (n ${String(c.capture_n)})`,
        `- Available (best moves): ${moneyR(c.available, currency)}`,
        `- Realised: ${moneyR(c.realised, currency)}`,
        `- Given back: ${moneyR(c.given_back, currency)}`,
      ]
  return ['## Move capture (ضبط حرکت)', '', ...figures, '']
}

function versus(report: StatsReport): string[] {
  const { versus: v, currency } = report
  const body = v === null
    ? ['Not applicable: compares only the simulator days on which the mechanical player placed a plan.']
    : [`- Days the player placed a plan: ${String(v.days_n)}`, '', '| side | n | net · R | per trade |', '|---|---|---|---|', `| me | ${amountCells(v.mine, currency)} |`, `| mechanical player | ${amountCells(v.player, currency)} |`]
  return ['## Mechanical player vs me (مکانیکی در برابر من)', '', ...body, '']
}

function speed(report: StatsReport): string[] {
  const line = (name: string, figure: { median_s: number | null; n: number }): string =>
    `- ${name}: ${figure.n < STATS_MIN_N || figure.median_s === null ? 'small sample' : `median ${String(figure.median_s)} s`} (n ${String(figure.n)})`
  return ['## Speed', '', line('Analysis → plan', report.speed.analysis_to_plan), line('Plan → send', report.speed.plan_to_send), '']
}

/** **STATS-1B's six blocks in `stats.md`**, right after «اجرای پلن», in the page's order (D-905 … D-907). */
export function blocksMarkdown(report: StatsReport): string[] {
  return [...process(report), ...skills(report.skills), ...breakouts(report), ...capture(report), ...versus(report), ...speed(report)]
}
