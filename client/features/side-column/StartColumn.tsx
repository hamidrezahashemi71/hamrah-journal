import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'

import styles from './SideColumn.module.css'
import { useStartColumnFits } from './useStartColumnFits.ts'

/**
 * **The column before the day** (GUARD-BOX-1 C5, its place ruled 2026-11-26 14:37; D-1143) — the side column's mirror:
 * fixed on the day column's inline-start side, between the navigation rail and the day, drawn only while that side leaves
 * `--feed-room` (its own measure, `useStartColumnFits`). Never in the page's flow, never over the day, a card's actions
 * or a dialog: the side column's layer, and only its boxes take a click.
 *
 * It holds the day's clock at its top on every day (CLOCK-1, D-1168), and «آخرین خواندن از متاتریدر» under it on today.
 */
export function StartColumn({ children }: { children: ReactNode }) {
  const { fits, edge } = useStartColumnFits()
  if (!fits || edge === null) return null
  return createPortal(
    <div className={styles.start} style={{ '--start-edge': `${String(edge)}px` } as CSSProperties} data-start-column>
      {children}
    </div>,
    document.body,
  )
}
