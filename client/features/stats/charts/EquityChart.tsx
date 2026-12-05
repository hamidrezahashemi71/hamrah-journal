import { formatMinor } from '../../../../shared/money.ts'
import type { EquityPoint } from '../../../../shared/schemas/stats.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { InfoHint } from '../../../design/index.ts'
import { VEIL } from '../../day-rules/index.ts'
import { jalaliDayLabel } from '../../journal/index.ts'
import { STATS_WORDS } from '../locale/index.ts'
import type { StatsMoney } from '../statsMoney.tsx'
import { ChartPointer, type ChartColumn } from './ChartPointer.tsx'
import { drawEquity, SIZE } from './geometry.ts'
import { moneyValue } from './pointer.ts'
import styles from './Equity.module.css'

type Line = 'balance' | 'equity' | 'peak' | 'r31' | 'r30'

/**
 * **«منحنی اکوئیتی» — balance and the day's lowest equity in one chart, with the peak and the firm's two limits**
 * (Toma, the brief's amendment B; D-897, D-900). Hand-drawn SVG, no chart library. **Left to right in both languages**,
 * Latin figures, one y-axis in the account's currency, no second axis (UI_DESIGN_SYSTEM §6). Each line is told apart
 * by its dash as well as its tone, and named in the legend in words (law 1); a day whose lowest equity is not known
 * breaks the line rather than being guessed, and a worst-case point is hollow. **R31 trailing is drawn by no line**
 * (D-990): the points carry no floor, and the legend says why in the KPI tile's own words — the two never disagree.
 * **Behind the balance's veil** (STATS-HIDE-1, D-1150) the axis says «••••» and no currency — a balance has no R; the
 * shape stays, so a fall still reads as a fall. **It says the day under the pointer** (UX-13 item 5, D-1154): each
 * line's level that day by its legend's word — «••••» while the money is veiled (a balance has no R).
 */
export function EquityChart({ points, currency, money, r31Trailing }: {
  points: readonly EquityPoint[]
  currency: string
  money: StatsMoney
  /** R31 trails the balance peak — `caps.total.state` is `trailing`: named in words, never a line. */
  r31Trailing: boolean
}) {
  const all = useWords(STATS_WORDS)
  const words = all.equity
  const drawing = drawEquity(points)
  if (drawing === null) return null
  const legend: readonly { line: Line; label: string; shown: boolean }[] = [
    { line: 'balance', label: words.legend.balance, shown: true },
    { line: 'equity', label: words.legend.equity, shown: drawing.equity.length > 0 },
    { line: 'peak', label: words.legend.peak, shown: true },
    { line: 'r31', label: words.legend.r31, shown: drawing.r31.length > 0 },
    { line: 'r30', label: words.legend.r30, shown: drawing.r30.length > 0 },
  ]
  const columns = drawing.columns.flatMap((column, index): ChartColumn[] => {
    const point = points[index]
    if (point === undefined) return []
    const lines: readonly { line: Line; minor: number | null; y: number | null }[] = [
      { line: 'balance', minor: point.balance_minor, y: column.balance },
      { line: 'equity', minor: point.equity_low_minor, y: column.equity },
      { line: 'peak', minor: point.peak_minor, y: column.peak },
      { line: 'r31', minor: point.r31_floor_minor, y: column.r31 },
      { line: 'r30', minor: point.r30_floor_minor, y: column.r30 },
    ]
    return [{
      x: column.x,
      title: `${point.day} · ${jalaliDayLabel(point.day)}`,
      rows: lines.flatMap((one) => (one.minor === null ? [] : [{ name: words.legend[one.line], value: moneyValue(one.minor, 'level', money) }])),
      marks: lines.flatMap((one) => (one.y === null ? [] : [{ y: one.y, line: one.line }])),
    }]
  })
  return (
    <figure className={styles.figure} data-equity-chart>
      <figcaption className={styles.question}>{words.question}</figcaption>
      <ChartPointer columns={columns} name={`${words.question} — ${all.pointer.hint}`}>{(marks) => (
        <svg className={styles.chart} viewBox={`0 0 ${String(SIZE.width)} ${String(SIZE.height)}`} role="img" aria-label={words.question}>
          {drawing.yTicks.map((tick) => (
            <g key={`y${String(tick.minor)}`}>
              <line className={styles.grid} x1={SIZE.left} x2={SIZE.width - SIZE.right} y1={tick.y} y2={tick.y} />
              <text className={styles.tick} x={SIZE.left - 6} y={tick.y + 4} textAnchor="end">{money === 'veiled' ? VEIL : formatMinor(tick.minor)}</text>
            </g>
          ))}
          {money === 'shown' && <text className={styles.unit} x={4} y={SIZE.top + 10}>{currency}</text>}
          {drawing.xTicks.map((tick, index) => (
            <text key={tick.day} className={styles.tick} x={tick.x} y={SIZE.height - 6} textAnchor={drawing.xTicks.length === 1 ? 'middle' : index === 0 ? 'start' : 'end'} data-x-tick={tick.day}>{tick.day}</text>
          ))}
          {drawing.r31.map((points31) => <polyline key={`r31${points31}`} className={`${styles.line} ${styles.r31}`} points={points31} />)}
          {drawing.r30.map((path) => <path key={path} className={`${styles.line} ${styles.r30}`} d={path} />)}
          <polyline className={`${styles.line} ${styles.peak}`} points={drawing.peak} />
          {drawing.equity.map((run) => <polyline key={`eq${run}`} className={`${styles.line} ${styles.equity}`} points={run} />)}
          {drawing.bounds.map((mark) => <circle key={`b${String(mark.x)}`} className={styles.bound} cx={mark.x} cy={mark.y} r={3} />)}
          <polyline className={`${styles.line} ${styles.balance}`} points={drawing.balance} />
          {marks}
        </svg>
      )}</ChartPointer>
      <ul className={styles.legend}>
        {legend.filter((item) => item.shown).map((item) => (
          <li key={item.line}>
            <svg className={styles.swatch} viewBox="0 0 24 8" aria-hidden="true"><line className={`${styles.line} ${styles[item.line]}`} x1={0} x2={24} y1={4} y2={4} /></svg>
            {item.label}
          </li>
        ))}
        {r31Trailing && <li data-legend="r31-trailing">{`${words.legend.r31}: ${all.kpi.trailing}`}</li>}
        {drawing.bounds.length > 0 && (
          <li>
            <svg className={styles.swatch} viewBox="0 0 24 8" aria-hidden="true"><circle className={styles.bound} cx={12} cy={4} r={3} /></svg>
            {words.legend.bound} <InfoHint id="stats-bound-hint" text={words.legend.boundHint} />
          </li>
        )}
      </ul>
    </figure>
  )
}
