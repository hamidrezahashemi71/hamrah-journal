import { jalaliDayLabel } from './jalali.ts'
import { shortDayLabel } from './month.ts'
import styles from './DayCaption.module.css'

/**
 * **The selected day, named in both calendars** — `2 Sep · 11 شهریور`. PHASE3 spec §11: the day tabs keep their
 * Gregorian numbers, and the Jalali date appears where a single day is identified. Shown in both languages, the
 * owner's ruling on 13a: the calendar is his, not the interface's.
 *
 * Each date is isolated in its own direction, so neither reorders the other: in a right-to-left page the
 * Gregorian day sits at the right and is read first, as the copy review wrote it (D-161, D-163).
 */
export function DayCaption({ day }: { day: string }) {
  return (
    <p className={styles.caption}>
      <bdi dir="ltr">{shortDayLabel(day)}</bdi>
      {' · '}
      <bdi dir="rtl" lang="fa">
        {jalaliDayLabel(day)}
      </bdi>
    </p>
  )
}
