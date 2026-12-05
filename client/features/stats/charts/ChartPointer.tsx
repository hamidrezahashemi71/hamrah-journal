import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'

import { useLanguage } from '../../../app/locale/useWords.ts'
import { SIZE } from './geometry.ts'
import { nearestColumn, stepColumn, tooltipStart } from './pointer.ts'
import styles from './Equity.module.css'

/** One line's value at a column — its legend's own word and the value as the chart's unit shows it (`pointer.ts`). */
export interface ColumnRow {
  readonly name: string
  readonly value: string
}

/** A column of a chart: where it is (the chart's units), what it is called (a date, a trade), each line's value and ring. */
export interface ChartColumn {
  readonly x: number
  readonly title: string
  readonly rows: readonly ColumnRow[]
  /** The rings on the lines at this column: each point's y and the sheet's class of its line (its own stroke). */
  readonly marks: readonly { readonly y: number; readonly line: string }[]
}

/** The box's width in px — `.tooltip`'s `inline-size` in the sheet, so its side can be chosen before it is drawn. */
const BOX_PX = 200

/**
 * **A chart says the column under the pointer** (UX-13 item 5, the plan's §2.9–2.12; D-1154) — wraps a chart's frame: the
 * pointer, or ← → once the frame has the focus (one Tab stop, named by the chart's question and how to read it), picks
 * the column nearest in x; a hairline and a ring on each line drawn there go into the chart's SVG (`children` draws it
 * and places them), and a box beside it names the column and every line's value. Focus shows the latest; Esc hides it.
 * The box is HTML in the page's direction inside the LTR frame, each figure LTR; never outside the frame.
 */
export function ChartPointer({ columns, name, children }: { columns: readonly ChartColumn[]; name: string; children: (marks: ReactNode) => ReactNode }) {
  const [at, setAt] = useState<number | null>(null)
  // px per chart unit, as last measured: the SVG scales to its frame, up to its own width.
  const [scale, setScale] = useState(1)
  const rtl = useLanguage() === 'fa'
  const column = at === null ? undefined : columns[at]
  const measure = (frame: HTMLElement): DOMRect | null => {
    const rect = frame.querySelector('svg')?.getBoundingClientRect() ?? null
    if (rect !== null && rect.width > 0) setScale(rect.width / SIZE.width)
    return rect
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const rect = measure(event.currentTarget)
    if (rect === null || rect.width === 0) return
    setAt(nearestColumn(columns.map((one) => one.x), ((event.clientX - rect.left) * SIZE.width) / rect.width))
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape' && at !== null) {
      event.preventDefault()
      setAt(null)
      return
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    setAt(stepColumn(at ?? columns.length - 1, event.key, columns.length))
  }
  const marks = column === undefined ? null : (
    <g data-chart-pointer aria-hidden="true">
      <line className={styles.hairline} x1={column.x} x2={column.x} y1={SIZE.top} y2={SIZE.height - SIZE.bottom} />
      {column.marks.map((mark) => <circle key={`${mark.line}-${String(mark.y)}`} className={`${styles.ring} ${styles[mark.line] ?? ''}`} cx={column.x} cy={mark.y} r={3} />)}
    </g>
  )
  const start = column === undefined ? 0 : tooltipStart(column.x * scale, SIZE.width * scale, BOX_PX)
  return (
    <div
      className={`${styles.frame} ${styles.pointed}`} dir="ltr" data-chart-ltr tabIndex={0} role="group" aria-label={name}
      onPointerMove={onPointerMove} onPointerLeave={() => { setAt(null) }} onKeyDown={onKeyDown}
      onFocus={(event) => { measure(event.currentTarget); setAt(columns.length === 0 ? null : columns.length - 1) }}
      onBlur={() => { setAt(null) }}
    >
      {children(marks)}
      {column !== undefined && (
        <div className={styles.tooltip} style={{ insetInlineStart: `${String(Math.round(start))}px` }} data-chart-tooltip>
          <div dir={rtl ? 'rtl' : 'ltr'}>
            <p className={styles.tipTitle}><bdi dir="auto">{column.title}</bdi></p>
            {column.rows.map((row) => (
              <p key={row.name} className={styles.tipRow} data-chart-row={row.name}>
                <span>{row.name}</span> <bdi className="tabular" dir="ltr">{row.value}</bdi>
              </p>
            ))}
          </div>
        </div>
      )}
      <p className={styles.live} aria-live="polite">{column === undefined ? '' : [column.title, ...column.rows.map((row) => `${row.name} ${row.value}`)].join(' · ')}</p>
    </div>
  )
}
