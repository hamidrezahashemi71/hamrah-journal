import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { ColumnHead } from './ColumnControls.tsx'
import { useDayColumns } from './dayColumnsContext.ts'
import styles from './SideColumn.module.css'
import { useSideColumnFits } from './useSideColumnFits.ts'

/**
 * **The column beside the day** (FIELD-3, D-636; FIELD-1G's box, D-625, before it): the sessions box, then the position
 * feed, fixed on the day column's inline-end side and drawn only while the window leaves `--feed-room` there — both or
 * neither, by the one measure. Never in the page's flow, so the header and the column keep their widths.
 *
 * In a portal on `body`, so `position: fixed` holds to the window whatever an ancestor of the day panel draws with.
 * `--feed-free` is the room measured past the column's edge; the column stands half of `--feed-room`'s spare from the
 * day, so it reads as beside the day, not at the window's edge.
 *
 * Its control (COL-HIDE-1, D-1206) is a sibling in the column's top padding, so the column's own children are as before;
 * where his choice applies, `--side-room` is the room it is given, and its width follows it.
 */
export function SideColumn({ children }: { children: ReactNode }) {
  const { fits, room } = useSideColumnFits()
  const { plan } = useDayColumns()
  if (!fits || room === null) return null
  const place = { '--feed-free': `${String(room)}px`, ...(plan.applied ? { '--side-room': `${String(room)}px` } : {}) } as CSSProperties
  return createPortal(
    <>
      <div className={styles.column} style={place} data-side-column>
        {children}
      </div>
      {plan.offered ? <div className={styles.sideHead} style={place}><ColumnHead column="side" place="corner" /></div> : null}
    </>,
    document.body,
  )
}
