import type { NewsDay } from '../../../shared/news/news-days.ts'
import { NewsBadge } from '../news-day/NewsBadge.tsx'
import { useDateVeil } from '../sim/dateVeil.ts'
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
export function DayCaption({ day, news }: { day: string; news?: NewsDay | undefined }) {
  // A random day in the simulator (SIM-3d, D-759): its tab already says «روز بازی» and the weekday; no date here.
  const veiled = useDateVeil() !== null
  return (
    <p className={styles.caption}>
      {veiled ? null : (
        <>
          <bdi dir="ltr">{shortDayLabel(day)}</bdi>
          {' · '}
          <bdi dir="rtl" lang="fa">
            {jalaliDayLabel(day)}
          </bdi>
        </>
      )}
      {/* «خبر» / «خبر ×2» on a news day (WRAP-2 item 2a). */}
      <NewsBadge day={news} />
    </p>
  )
}
