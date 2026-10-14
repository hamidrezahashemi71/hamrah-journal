import { useState } from 'react'

import type { NewsDay } from '../../../shared/news/news-days.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { NEWS_DAY_WORDS } from './locale/index.ts'
import { newsPlan } from './newsDay.ts'
import styles from './NewsDay.module.css'

/**
 * **«برنامهٔ خبر»** (WRAP-2 item 2c) — under the balance tile, on a news day only, a full-width line of its own
 * (BUG-1, D-568). Collapsed it is the next release in full — «CPI · 16:00 · 15:45 ببند یا سربه‌سر», his time and the
 * existing rule's flat-or-breakeven time — and «و 5 رویداد دیگر»; open, every release grouped by its minute, past ones
 * muted. Advice; no new rule. "Now" is read at render, as the size's news row reads it.
 */
export function NewsPlan({ day }: { day: NewsDay | undefined }) {
  const words = useWords(NEWS_DAY_WORDS)
  const [open, setOpen] = useState(false)
  const plan = newsPlan(day, Date.now())
  if (plan === null) return null
  const { next } = plan
  return (
    <section className={styles.plan} aria-label={words.plan} data-news-plan>
      <span className={styles.planTitle}>{words.plan}</span>
      <span className={next.past ? styles.past : undefined} data-news-plan-next>{words.planLine(next.name, next.local, next.flatBy)}</span>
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
