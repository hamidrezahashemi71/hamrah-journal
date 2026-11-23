import type { Ref } from 'react'

import type { NewsDay } from '../../../shared/news/news-days.ts'
import type { DayWatchView } from '../../../shared/watch/view.ts'
import { NewsBadge } from '../news-day/NewsBadge.tsx'
import { useDateVeil } from '../sim/dateVeil.ts'
import { WatchLine } from '../watch/WatchLine.tsx'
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
 *
 * Under it, «دیده‌بانی: … · کامل / ناقص / نبود» — whether the journal was watching this day (WATCH-1, D-955).
 *
 * **The date row's far end** (UX-11 item 20, D-1081): an empty place, handed to the caller through `endRef` — today's
 * «آیین پیش‌بازار» line is drawn there by the day's panel, which names the routine (this file names no module). The row
 * keeps the small button's height on every day, so the cards start at one height whatever stands at its end (D-638).
 */
export function DayCaption({ day, news, watch, endRef }: {
  day: string; news?: NewsDay | undefined; watch?: DayWatchView | null | undefined; endRef?: Ref<HTMLDivElement> | undefined
}) {
  // A random day in the simulator (SIM-3d, D-759): its tab already says «روز بازی» and the weekday; no date here.
  const veiled = useDateVeil() !== null
  return (
    <>
      <div className={styles.row}>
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
        <div ref={endRef} className={styles.end} data-caption-end />
      </div>
      <WatchLine watch={watch} />
    </>
  )
}
