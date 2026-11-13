import type { Importance } from '../../../shared/news/calendar.ts'
import styles from './NewsDay.module.css'

const SHAPE: Readonly<Record<Importance, string | undefined>> = { HIGH: styles.high, MEDIUM: styles.medium }

/**
 * **One release's mark on the news line** (UX-8 A7, built in GREEN-4; D-985): filled for a high-impact release — the
 * one that acts — hollow for a medium one, which is shown and does nothing else. The shape says it, never the colour
 * alone (UI_DESIGN_SYSTEM law 1); its word is its accessible name, so the line's own text is unchanged. The legend is
 * the (i) beside «برنامهٔ خبر».
 */
export function NewsMark({ importance, label }: { importance: Importance; label: string }) {
  return <span role="img" aria-label={label} className={`${styles.mark ?? ''} ${SHAPE[importance] ?? ''}`} data-news-importance={importance} />
}
