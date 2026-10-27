import { useEffect, useState } from 'react'

import type { NewsDay } from '../../../shared/news/news-days.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { LOCAL_CLOCK_WORDS } from '../local-clock/locale/index.ts'
import { browserZoneName, useLocalClock } from '../local-clock/localClock.ts'
import { NEWS_DAY_WORDS } from './locale/index.ts'
import { newsPlan, type Countdown, type NewsLine } from './newsDay.ts'
import styles from './NewsDay.module.css'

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
 */
export function NewsPlan({ day }: { day: NewsDay | undefined }) {
  const words = useWords(NEWS_DAY_WORDS)
  const clockWords = useWords(LOCAL_CLOCK_WORDS)
  const [localClock] = useLocalClock()
  const [open, setOpen] = useState(false)
  const nowMs = useTicking()
  const plan = newsPlan(day, nowMs)
  if (plan === null) {
    const quiet = day?.state === 'known'
    return (
      <section className={styles.plan} aria-label={words.plan} data-news-plan={quiet ? 'quiet' : 'unknown'}>
        <span className={styles.placeholder}>{quiet ? words.quiet : words.unknown}</span>
      </section>
    )
  }
  const { next } = plan
  /** «15:30 بروکر · 16:00 تهران · 8 دقیقه دیگر» (WRAP-3-LIVE item 2, D-763): both figures the server's (D-348). */
  const clocks = (line: NewsLine, countdown: Countdown): string => [
    words.brokerClock(line.broker),
    ...(localClock === 'shown' ? [words.localClock(line.local, clockWords.zone[browserZoneName()])] : []),
    ...(countdown === null ? [] : [countdown.state === 'window' ? words.inWindow : words.inMinutes(countdown.minutes)]),
  ].join(' · ')
  const line = words.planLine(next.name, clocks(next, plan.countdown), next.flatBy)
  return (
    <section className={styles.plan} aria-label={words.plan} data-news-plan="plan">
      <span className={styles.planTitle}>{words.plan}</span>
      <span className={`${styles.next} ${next.past ? styles.past : ''}`} title={line} data-news-plan-next>{line}</span>
      {plan.others > 0 && (
        <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => { setOpen(!open) }} data-news-plan-toggle>
          {words.more(plan.others)}
        </Button>
      )}
      {open && plan.others > 0 && (
        <ul className={styles.planLines}>
          {plan.groups.map((group) => (
            <li key={`${group.local}-${group.names.join()}`} className={group.past ? styles.past : undefined} data-news-plan-line>
              {words.planGroup(group.local, group.names)}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** "Now", read again every 15 s — so the countdown moves while the page stays open. */
function useTicking(): number {
  const [nowMs, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => { setNow(Date.now()) }, 15_000)
    return () => { window.clearInterval(timer) }
  }, [])
  return nowMs
}
