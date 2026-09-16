import type { DayLimitCheck } from '../../../shared/day-limit.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { formatPct } from '../cards/risk/format.ts'
import { JOURNAL_WORDS } from './locale/index.ts'
import styles from './DayLimitNote.module.css'

/**
 * **A day's loss against the daily limit** (14, D-205) — one computation (`dayLimitCheck`), two tones, chosen by
 * when the day is. The 11e split between advice and a mark (D-140), reused:
 *
 * - **Today**, on any net loss: advice, before the next trade — the moment it can still change what he does. Past
 *   the limit it says what his own rule says.
 * - **A past day**, only when it went past the limit: a mark, a fact noted quietly. Nothing on a past day can be
 *   acted on, and a warning about it would be scolding.
 * - **A day ahead of today**: nothing. It has not been traded.
 *
 * `YYYY-MM-DD` compares as a string in calendar order. Never blocks anything: the journal records what he did.
 * Also used on the plan form, where the dialog passes today's check only when the form writes in today.
 */
export function DayLimitNote({ check, day, today }: { check: DayLimitCheck | null; day: string; today: string }) {
  const words = useWords(JOURNAL_WORDS).dayLimit
  if (check === null || day > today) return null
  const loss = formatPct(check.lossBp)
  const limit = formatPct(check.limitBp)

  if (day === today) {
    return (
      <p className={`${styles.note} ${styles.advice}`} role="status">
        {check.reached ? words.reached(loss, limit) : words.under(loss, limit)}
      </p>
    )
  }
  return check.reached ? <p className={`${styles.note} ${styles.mark}`}>{words.past(loss, limit)}</p> : null
}
