import { useWords } from '../../app/locale/useWords.ts'
import { useDayRules } from './dayRules.ts'
import { DAY_RULES_WORDS } from './locale/index.ts'
import styles from './MoodGateBanner.module.css'

/**
 * **Q1 — the day is over** (GREEN-2, D-665): one red line across the top of every view, from the first mood of the
 * day that is one of his `end_moods` until the broker's day rolls over. **No dismiss**, and a calmer mood after it
 * does not clear it — his rule. It warns: nothing under it is blocked, and every save still goes through (D-388's
 * guard never acts).
 */
export function MoodGateBanner({ accountId }: { accountId: string | null }) {
  const words = useWords(DAY_RULES_WORDS)
  const gate = useDayRules(accountId)?.gate ?? null
  if (gate === null) return null
  return (
    <div className={styles.banner} role="alert" data-mood-gate={gate.mood}>
      {words.banner(words.short[gate.mood])}
    </div>
  )
}
