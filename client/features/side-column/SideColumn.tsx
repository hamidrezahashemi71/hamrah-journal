import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'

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
 */
export function SideColumn({ children }: { children: ReactNode }) {
  const { fits, room } = useSideColumnFits()
  if (!fits || room === null) return null
  return createPortal(
    <div className={styles.column} style={{ '--feed-free': `${String(room)}px` } as CSSProperties} data-side-column>
      {children}
    </div>,
    document.body,
  )
}
