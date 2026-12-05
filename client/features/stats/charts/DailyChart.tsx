import { formatMinor } from '../../../../shared/money.ts'
import type { DailyPoint } from '../../../../shared/schemas/stats-layout.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { signedR } from '../../cards/kinds/trade/outcome/excursionText.ts'
import { jalaliDayLabel } from '../../journal/index.ts'
import { STATS_WORDS } from '../locale/index.ts'
import { MoneyR } from '../MoneyR.tsx'
import type { StatsMoney } from '../statsMoney.tsx'
import { R_SYMBOL, type StatsUnit } from '../unit.ts'
import { ChartPointer, type ChartColumn } from './ChartPointer.tsx'
import { drawDaily } from './daily-geometry.ts'
import { SIZE } from './geometry.ts'
import { pairValue } from './pointer.ts'
import styles from './Equity.module.css'

/**
 * **«سود و زیان روزانه»** (STATS-1C B2, D-987) — each day's trades as a bar from zero, and the period's running total as
 * a line on the same axis (one y-axis, never two). Hand-drawn SVG, **left to right in both languages**, Latin figures;
 * bars in one chart neutral with their sign by position — no profit or loss tint, so the chart looks the same on a red
 * week and a green one (D-900). The legend names both in words; the line's entry carries the period's total in money
 * AND R (R5), whatever the axis shows. **It says the day under the pointer** (UX-13 item 5, D-1154): its trades' P&L and
 * the running total in the unit shown — R while the money is veiled.
 */
export function DailyChart({ points, unit, money, currency }: { points: readonly DailyPoint[]; unit: StatsUnit; money: StatsMoney; currency: string }) {
  const words = useWords(STATS_WORDS)
  const say = words.daily
  const drawing = drawDaily(points, unit)
  if (drawing === null) return <p className={styles.question} data-chart-empty>{words.none}</p>
  const label = (value: number): string => (unit === 'money' ? formatMinor(value) : signedR(value))
  const total = points.at(-1)?.cumulative
  const value = (figure: NonNullable<DailyPoint['total']>): string => pairValue(figure, unit, money, words.pointer.unknown)
  const columns = drawing.columns.flatMap((column, index): ChartColumn[] => {
    const point = points[index]
    if (point === undefined) return []
    return [{
      x: column.x,
      title: `${point.day} · ${jalaliDayLabel(point.day)}`,
      rows: [...(point.total === null ? [] : [{ name: say.bars, value: value(point.total) }]), { name: say.line, value: value(point.cumulative) }],
      marks: column.cumulative === null ? [] : [{ y: column.cumulative, line: 'cumulative' }],
    }]
  })
  return (
    <figure className={styles.figure} data-daily-chart>
      <figcaption className={styles.question}>{say.question}</figcaption>
      <ChartPointer columns={columns} name={`${say.question} — ${words.pointer.hint}`}>{(marks) => (
        <svg className={styles.chart} viewBox={`0 0 ${String(SIZE.width)} ${String(SIZE.height)}`} role="img" aria-label={say.question}>
          {drawing.yTicks.map((tick) => (
            <g key={`y${String(tick.value)}`}>
              <line className={styles.grid} x1={SIZE.left} x2={SIZE.width - SIZE.right} y1={tick.y} y2={tick.y} />
              <text className={styles.tick} x={SIZE.left - 6} y={tick.y + 4} textAnchor="end">{label(tick.value)}</text>
            </g>
          ))}
          <text className={styles.unit} x={4} y={SIZE.top + 10}>{unit === 'money' ? currency : R_SYMBOL}</text>
          {drawing.xTicks.map((tick, index) => (
            <text key={tick.day} className={styles.tick} x={tick.x} y={SIZE.height - 6} textAnchor={drawing.xTicks.length === 1 ? 'middle' : index === 0 ? 'start' : 'end'} data-x-tick={tick.day}>{tick.day}</text>
          ))}
          {drawing.bars.map((bar) => <rect key={bar.day} className={styles.bar} x={bar.x} y={bar.y} width={bar.width} height={bar.height} data-bar={bar.day} />)}
          {drawing.cumulative.map((run) => <polyline key={`c${run}`} className={`${styles.line} ${styles.cumulative}`} points={run} />)}
          {marks}
        </svg>
      )}</ChartPointer>
      <ul className={styles.legend}>
        <li>
          <svg className={styles.swatch} viewBox="0 0 24 8" aria-hidden="true"><rect className={styles.bar} x={8} y={0} width={8} height={8} /></svg>
          {say.bars}
        </li>
        <li data-cell="daily-total">
          <svg className={styles.swatch} viewBox="0 0 24 8" aria-hidden="true"><line className={`${styles.line} ${styles.cumulative}`} x1={0} x2={24} y1={4} y2={4} /></svg>
          {say.line} · {say.total} {total === undefined ? null : <MoneyR figure={total} currency={currency} />}
        </li>
      </ul>
    </figure>
  )
}
