import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { ColumnHead } from './ColumnControls.tsx'
import { useDayColumns } from './dayColumnsContext.ts'
import styles from './SideColumn.module.css'
import { useStartColumnFits } from './useStartColumnFits.ts'

/**
 * **The column before the day** (GUARD-BOX-1 C5, its place ruled 2026-11-26 14:37; D-1143) — the side column's mirror:
 * fixed on the day column's inline-start side, between the navigation rail and the day, drawn only while that side leaves
 * `--feed-room` (its own measure, `useStartColumnFits`). Never in the page's flow, never over the day, a card's actions
 * or a dialog: the side column's layer, and only its boxes take a click.
 *
 * It holds the day's clock at its top on every day (CLOCK-1, D-1168), and «آخرین خواندن از متاتریدر» under it on today.
 *
 * Its control (COL-HIDE-1, D-1206) is a sibling in the column's top padding, so the column's own children are as before;
 * where his choice applies, `--start-room` is the room it is given, and its width follows it (`SideColumn.module.css`).
 */
export function StartColumn({ children }: { children: ReactNode }) {
  const { fits, room, edge } = useStartColumnFits()
  const { plan } = useDayColumns()
  if (!fits || edge === null) return null
  const place = { '--start-edge': `${String(edge)}px`, ...(plan.applied && room !== null ? { '--start-room': `${String(room)}px` } : {}) } as CSSProperties
  return createPortal(
    <>
      <div className={styles.start} style={place} data-start-column>
        {children}
      </div>
      {plan.offered ? <div className={styles.startHead} style={place}><ColumnHead column="clock" place="corner" /></div> : null}
    </>,
    document.body,
  )
}
