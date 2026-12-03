import { useWords } from '../../app/locale/useWords.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import type { AccountChildCounts } from './api.ts'
import { ACCOUNTS_WORDS } from './locale/index.ts'
import styles from './DeleteAccountDialog.module.css'

/**
 * **What deleting the account takes with it, line by line** (CLAUDE.md rule 6) — the TRUE counts the dialog read, each a
 * line only when there is one; pure, so every line is pinned as markup (`delete-count-lines.test.ts` — data-integrity-
 * reviewer's note 4 on CHART-1 commit 3: the chart levels' line). Moved out of `DeleteAccountDialog` unchanged.
 */
export function DeleteCountLines({ counts }: { readonly counts: AccountChildCounts }) {
  const words = useWords(ACCOUNTS_WORDS).delete
  const common = useWords(COMMON_WORDS)
  return (
    <>
      {/* An account holding only reviews is not one where "only the account itself is deleted": the reviews' line says it. */}
      {(counts.reviews + counts.price_alerts + counts.contexts + counts.reminders + counts.tags + counts.moods + counts.day_ends + counts.pauses + counts.chart_levels + counts.executor_orders + counts.wait_tasks + counts.ai_days + counts.lessons + counts.routines === 0 || counts.cards > 0 || counts.images > 0) && <p className={styles.line}>{words.body(counts.cards, counts.images)}</p>}
      {counts.reviews > 0 && <p className={styles.line} data-delete-reviews>{words.reviews(counts.reviews)}</p>}
      {counts.price_alerts > 0 && <p className={styles.line} data-delete-price-alerts>{words.priceAlerts(counts.price_alerts)}</p>}
      {counts.contexts > 0 && <p className={styles.line} data-delete-contexts>{words.contexts(counts.contexts)}</p>}
      {counts.reminders > 0 && <p className={styles.line} data-delete-reminders>{words.reminders(counts.reminders)}</p>}
      {counts.tags > 0 && <p className={styles.line} data-delete-tags>{words.tags(counts.tags)}</p>}
      {counts.tagged_lessons > 0 && <p className={styles.line} data-delete-tagged-lessons>{words.taggedLessons(counts.tagged_lessons)}</p>}
      {counts.revisions > 0 && <p className={styles.line} data-delete-revisions>{words.revisions(counts.revisions)}</p>}
      {counts.moods > 0 && <p className={styles.line} data-delete-moods>{words.moods(counts.moods)}</p>}
      {counts.day_ends > 0 && <p className={styles.line} data-delete-day-ends>{words.dayEnds(counts.day_ends)}</p>}
      {counts.pauses > 0 && <p className={styles.line} data-delete-pauses>{words.pauses(counts.pauses)}</p>}
      {counts.chart_levels > 0 && <p className={styles.line} data-delete-chart-levels>{words.chartLevels(counts.chart_levels)}</p>}
      {counts.executor_orders > 0 && <p className={styles.line} data-delete-executor-orders>{words.executorOrders(counts.executor_orders)}</p>}
      {counts.settlements > 0 && <p className={styles.line} data-delete-settlements>{words.settlements(counts.settlements)}</p>}
      {counts.wait_tasks > 0 && <p className={styles.line} data-delete-wait-tasks>{words.waitTasks(counts.wait_tasks)}</p>}
      {counts.ai_days > 0 && <p className={styles.line} data-delete-ai-days>{words.aiDays(counts.ai_days)}</p>}
      {counts.lessons > 0 && <p className={styles.line} data-delete-lessons>{words.lessons(counts.lessons)}</p>}
      {counts.routines > 0 && <p className={styles.line} data-delete-routines>{words.routines(counts.routines)}</p>}
      {counts.live_orders > 0 && <p className={styles.warning} role="alert" data-delete-live-orders>{words.liveOrders(counts.live_orders)}</p>}
      <p className={styles.warning}>{common.delete.cannotUndo}</p>
    </>
  )
}
