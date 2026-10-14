import type { NewsDay } from '../../../shared/news/news-days.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { NEWS_DAY_WORDS } from './locale/index.ts'
import { newsLines } from './newsDay.ts'
import styles from './NewsDay.module.css'

/**
 * **«برنامهٔ خبر»** (WRAP-2 item 2c) — under the balance tile, on a news day only: each release as
 * «CPI · 16:00 · 15:45 ببند یا سربه‌سر», his time, and the existing rule's flat-or-breakeven time. Advice; no new rule.
 */
export function NewsPlan({ day }: { day: NewsDay | undefined }) {
  const words = useWords(NEWS_DAY_WORDS)
  const lines = newsLines(day)
  if (lines.length === 0) return null
  return (
    <section className={styles.plan} aria-label={words.plan} data-news-plan>
      <span className={styles.planTitle}>{words.plan}</span>
      <ul className={styles.planLines}>
        {lines.map((line) => (
          <li key={`${line.local}-${line.name}`} data-news-plan-line>{words.planLine(line.name, line.local, line.flatBy)}</li>
        ))}
      </ul>
    </section>
  )
}
