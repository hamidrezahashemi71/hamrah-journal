import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'

import { useWords } from '../../app/locale/useWords.ts'
import { Icon } from '../../design/icons/index.ts'
import type { DayColumn } from './columns.ts'
import styles from './ColumnControls.module.css'
import { useDayColumns } from './dayColumnsContext.ts'
import { COLUMN_WORDS } from './locale/index.ts'

/** Which way a column goes when it hides — its chevron points there; a strip's points back into the page. */
const TOWARDS: Readonly<Record<DayColumn, 'start' | 'end'>> = { clock: 'start', day: 'end', side: 'end' }
const BACK: Readonly<Record<DayColumn, 'start' | 'end'>> = { clock: 'end', day: 'start', side: 'start' }

/**
 * **A shown column's control, at its head** (COL-HIDE-1, D-1206): the side box's fold, in its look — a button named for a
 * screen reader, in the Tab order, `aria-expanded` saying the column is shown. The last column he left shown keeps it,
 * disabled (`aria-disabled`, so it stays reachable and says so). `row` stands at the end of the day's month row;
 * `corner` in a side column's top padding, so no box below it moves. Not offered on a phone.
 */
export function ColumnHead({ column, place }: { column: DayColumn; place: 'row' | 'corner' }) {
  const { plan, hide } = useDayColumns()
  const words = useWords(COLUMN_WORDS)
  if (!plan.offered) return null
  const able = plan.canHide[column]
  return (
    <button
      type="button" className={styles.control} data-place={place} data-towards={TOWARDS[column]} data-column-head={column}
      aria-expanded="true" aria-disabled={able ? undefined : true} aria-label={words.hide} title={words.hide}
      onClick={() => { if (able) hide(column) }}
    >
      <Icon name="chevron" size="glyph" />
    </button>
  )
}

/**
 * **The strips the columns he hid leave** (COL-HIDE-1, D-1206): each at its column's place — the clock's against the rail,
 * the day's where the day was, the side's at the window's edge — with the press that brings it back, named for the
 * column. Fixed, in a portal, as the side columns are; only the press takes a click.
 */
export function ColumnStrips({ edges }: { edges: { readonly rail: number; readonly start: number } }) {
  const { plan, show } = useDayColumns()
  const words = useWords(COLUMN_WORDS)
  if (plan.strips.length === 0) return null
  const edgeOf = (column: DayColumn): number | null => (column === 'side' ? null : column === 'clock' ? edges.rail : edges.rail + edges.start)
  return createPortal(
    <>
      {plan.strips.map((column) => {
        const edge = edgeOf(column)
        const name = words.show(words.names[column])
        return (
          <div
            key={column} className={styles.strip} data-strip-of={column} data-at={edge === null ? 'end' : 'start'}
            style={edge === null ? undefined : ({ '--strip-edge': `${String(edge)}px` } as CSSProperties)}
          >
            <button
              type="button" className={styles.control} data-place="strip" data-towards={BACK[column]} data-column-strip={column}
              aria-expanded="false" aria-label={name} title={name} onClick={() => { show(column) }}
            >
              <Icon name="chevron" size="glyph" />
            </button>
          </div>
        )
      })}
    </>,
    document.body,
  )
}
