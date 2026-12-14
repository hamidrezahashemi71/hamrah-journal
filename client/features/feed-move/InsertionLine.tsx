import type { LinePlace } from './gap.ts'
import styles from './InsertionLine.module.css'

/**
 * **Where the dragged card would land** (FEED-MOVE-1, D-1184; his Q1 = A, 2026-12-01 22:38) — a solid line the list's whole
 * width, with a dot at its start, drawn inside the row it lies on: out of the flow, so no card moves under the pointer, and
 * unseen by it, so the row goes on taking the drag. The attach's sign stays the dashed box around a card; never both at once.
 */
export function InsertionLine({ place }: { place: LinePlace }) {
  return <span className={styles.line} data-insertion-line={place} aria-hidden="true" />
}
