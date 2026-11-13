import { useState } from 'react'

import type { NewsDay } from '../../../shared/news/news-days.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, InfoHint } from '../../design/index.ts'
import { LOCAL_CLOCK_WORDS } from '../local-clock/locale/index.ts'
import { browserZoneName, useLocalClock } from '../local-clock/localClock.ts'
import { NEWS_DAY_WORDS } from './locale/index.ts'
import { NewsMark } from './NewsMark.tsx'
import { newsPlan, type Countdown, type NewsLine } from './newsDay.ts'
import styles from './NewsDay.module.css'
import { useTicking } from './useTicking.ts'
import { useNoInstrument } from '../terminal/checklist/NoInstrument.tsx'

/**
 * **«برنامهٔ خبر»** (WRAP-2 item 2c) — under the balance tile, a full-width line of its own (BUG-1, D-568). Collapsed it
 * is the next release — «CPI · 15:30 بروکر · 16:00 تهران · 8 دقیقه دیگر · 15:45 ببند یا سربه‌سر», the broker's time, his
 * (unless he turned it off), the countdown (WRAP-3-LIVE item 2) and the existing rule's flat-or-breakeven time,
 * cut short on a narrow screen and whole in its tooltip — and «و 5 رویداد دیگر»; open, every release grouped by its
 * minute, past ones muted. Advice; no new rule. "Now" is read at render, as the size's news row reads it.
 *
 * **Always there** (BUG-2, D-569): a day with no release says «امروز خبر مهمی نیست», and a day the calendar cannot
 * answer for «تقویم خبر در دسترس نیست» — one muted line in the same reserved height, so the calendar never shifts.
 * Unknown covers no read at all too (failed, or a day outside the month read): nothing is known about it either.
 *
 * **One mark per release** (UX-8 A7 in GREEN-4, D-985): ● before a high-impact one, ○ before a medium one, the legend
 * in the (i) beside the title — no new row. High stays in front: the collapsed line is the next high-impact release as
 * before; a day of medium releases only says «امروز خبر مهمی نیست» in its place and keeps its toggle.
 */
export function NewsPlan({ day }: { day: NewsDay | undefined }) {
  const words = useWords(NEWS_DAY_WORDS)
  const clockWords = useWords(LOCAL_CLOCK_WORDS)
  const [localClock] = useLocalClock()
  const [open, setOpen] = useState(false)
  const nowMs = useTicking()
  const plan = newsPlan(day, nowMs)
  // TERM-1 item 4: an unknown calendar on an account with no instrument is the strip's one line, not a second one here.
  const noInstrument = useNoInstrument()
  if (plan === null && day?.state !== 'known' && noInstrument) return null
  if (plan === null) {
    const quiet = day?.state === 'known'
    return (
      <section className={styles.plan} aria-label={words.plan} data-news-plan={quiet ? 'quiet' : 'unknown'}>
        <span className={styles.placeholder}>{quiet ? words.quiet : words.unknown}</span>
      </section>
    )
  }
  const { next } = plan
  const mark = (importance: 'HIGH' | 'MEDIUM') => <NewsMark importance={importance} label={words.importance[importance]} />
  /** «15:30 بروکر · 16:00 تهران · 8 دقیقه دیگر» (WRAP-3-LIVE item 2, D-763): both figures the server's (D-348). */
  const clocks = (line: NewsLine, countdown: Countdown): string => [
    words.brokerClock(line.broker),
    ...(localClock === 'shown' ? [words.localClock(line.local, clockWords.zone[browserZoneName()])] : []),
    ...(countdown === null ? [] : [countdown.state === 'window' ? words.inWindow : words.inMinutes(countdown.minutes)]),
  ].join(' · ')
  const line = next === null ? null : words.planLine(next.name, clocks(next, plan.countdown), next.flatBy)
  return (
    <section className={styles.plan} aria-label={words.plan} data-news-plan={next === null ? 'medium' : 'plan'}>
      <span className={styles.planTitle}>{words.plan}<InfoHint text={words.legend} /></span>
      {next === null || line === null
        ? <span className={`${styles.next} ${styles.past}`} data-news-plan-next>{words.quiet}</span>
        : <span className={`${styles.next} ${next.past ? styles.past : ''}`} title={line} data-news-plan-next>{mark('HIGH')}{line}</span>}
      {plan.others > 0 && (
        <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => { setOpen(!open) }} data-news-plan-toggle>
          {words.more(plan.others)}
        </Button>
      )}
      {open && plan.others > 0 && (
        <ul className={styles.planLines}>
          {plan.groups.map((group) => (
            <li key={`${group.local}-${group.items.map((item) => item.name).join()}`} className={group.past ? styles.past : undefined} data-news-plan-line>
              {words.planGroup(group.local, group.items.map((item, at) => <span key={`${item.name}-${String(at)}`} className={styles.item}>{mark(item.importance)}{item.name}</span>))}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
