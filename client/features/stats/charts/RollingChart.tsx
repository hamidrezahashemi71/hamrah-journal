import { formatMinor } from '../../../../shared/money.ts'
import type { RollingPoint } from '../../../../shared/schemas/stats-expectancy.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { signedR } from '../../cards/kinds/trade/outcome/excursionText.ts'
import { jalaliDayLabel } from '../../journal/index.ts'
import { STATS_WORDS } from '../locale/index.ts'
import { MoneyR } from '../MoneyR.tsx'
import type { StatsMoney } from '../statsMoney.tsx'
import { R_SYMBOL, type StatsUnit } from '../unit.ts'
import { ChartPointer, type ChartColumn } from './ChartPointer.tsx'
import { SIZE } from './geometry.ts'
import { pairValue } from './pointer.ts'
import { drawRolling } from './rolling-geometry.ts'
import styles from './Equity.module.css'

type Window = 'w20' | 'w50'

/**
 * **«امید ریاضی در طول زمان»** (STATS-1C A3, D-986) — the mean of the last 20 and the last 50 closed trades, as each
 * trade closes. Hand-drawn SVG; **left to right in both languages**, Latin figures, one y-axis in the unit chosen, zero
 * as a hairline (UI_DESIGN_SYSTEM §6). The two lines are told apart by dash and tone and named in words; each legend
 * entry carries its latest figure in money AND R (R5), whatever the axis shows. **It says the trade under the pointer**
 * (UX-13 item 5, D-1154): its date, its number, each line's mean in the unit shown — R while the money is veiled.
 */
export function RollingChart({ w20, w50, unit, money, currency }: {
  w20: readonly RollingPoint[]
  w50: readonly RollingPoint[]
  unit: StatsUnit
  money: StatsMoney
  currency: string
}) {
  const words = useWords(STATS_WORDS)
  const say = words.rolling
  const drawing = drawRolling(w20, w50, unit)
  if (drawing === null) return <p className={styles.question} data-chart-empty>{words.none}</p>
  const label = (value: number): string => (unit === 'money' ? formatMinor(value) : signedR(value))
  const longer = new Map(w50.map((point) => [point.k, point]))
  const columns = drawing.columns.flatMap((column): ChartColumn[] => {
    const point = w20.find((one) => one.k === column.k)
    if (point === undefined) return []
    const other = longer.get(column.k)
    const value = (of: RollingPoint): string => pairValue(of.mean, unit, money, words.pointer.unknown)
    return [{
      x: column.x,
      title: `${point.day} · ${jalaliDayLabel(point.day)} · ${words.pointer.trade(column.k)}`,
      rows: [{ name: say.w20, value: value(point) }, ...(other === undefined ? [] : [{ name: say.w50, value: value(other) }])],
      marks: [...(column.w20 === null ? [] : [{ y: column.w20, line: 'w20' }]), ...(column.w50 === null ? [] : [{ y: column.w50, line: 'w50' }])],
    }]
  })
  const legend: readonly { line: Window; text: string; latest: RollingPoint | undefined }[] = [
    { line: 'w20', text: say.w20, latest: w20.at(-1) },
    { line: 'w50', text: say.w50, latest: w50.at(-1) },
  ]
  return (
    <figure className={styles.figure} data-rolling-chart>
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
            <text key={tick.k} className={styles.tick} x={tick.x} y={SIZE.height - 6} textAnchor={drawing.xTicks.length === 1 ? 'middle' : index === 0 ? 'start' : 'end'} data-x-tick={tick.day}>{tick.day}</text>
          ))}
          {drawing.w50.map((run) => <polyline key={`w50${run}`} className={`${styles.line} ${styles.w50}`} points={run} />)}
          {drawing.w20.map((run) => <polyline key={`w20${run}`} className={`${styles.line} ${styles.w20}`} points={run} />)}
          {marks}
        </svg>
      )}</ChartPointer>
      <ul className={styles.legend}>
        {legend.filter((item) => item.latest !== undefined).map((item) => (
          <li key={item.line} data-cell={`rolling-${item.line}`}>
            <svg className={styles.swatch} viewBox="0 0 24 8" aria-hidden="true"><line className={`${styles.line} ${styles[item.line]}`} x1={0} x2={24} y1={4} y2={4} /></svg>
            {item.text} · {say.latest} {item.latest === undefined ? null : <MoneyR figure={item.latest.mean} currency={currency} />}
          </li>
        ))}
      </ul>
    </figure>
  )
}
