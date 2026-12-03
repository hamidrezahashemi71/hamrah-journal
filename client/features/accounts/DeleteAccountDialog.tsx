import { useState } from 'react'

import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Dialog, useToast } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { deleteAccount, readAccountCounts } from './api.ts'
import { ACCOUNTS_WORDS } from './locale/index.ts'
import styles from './DeleteAccountDialog.module.css'

/**
 * The confirmation for a destructive action, which must state the TRUE child counts
 * (CLAUDE.md rule 6, SPEC.md §5) — never a generic "Are you sure?".
 *
 * The counts are read from the server when the dialog opens rather than passed in from a list
 * that may be minutes stale, because the whole value of this dialog is that the number is right.
 * Until they arrive the confirm button stays disabled: offering to delete before knowing what
 * would be deleted is the thing this is meant to prevent. A delete that fails keeps the dialog open and says why in a
 * toast (D-818).
 */
interface DeleteAccountDialogProps {
  accountId: string
  accountName: string
  open: boolean
  onCancel: () => void
  onDeleted: () => void
}

export function DeleteAccountDialog({
  accountId,
  accountName,
  open,
  onCancel,
  onDeleted,
}: DeleteAccountDialogProps) {
  const counts = useResource(
    (signal) => readAccountCounts(accountId, signal),
    [open ? accountId : null],
  )
  const [deleting, setDeleting] = useState(false)
  const say = useToast()
  const words = useWords(ACCOUNTS_WORDS).delete
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()

  async function handleDelete(): Promise<void> {
    setDeleting(true)
    try {
      await deleteAccount(accountId)
      onDeleted()
    } catch (cause: unknown) {
      say({ key: 'account-delete', tone: 'error', text: errorText(cause, words.error) })
    } finally {
      setDeleting(false)
    }
  }

  /*
   * The name is the only user-entered part of the heading, so it is the only part that decides its
   * own direction. On the whole string `dir="auto"` would have resolved against the `D` of
   * "Delete" and never reached the name — and as a template string there was no element to put the
   * attribute on at all, which is why `Dialog.title` became a `ReactNode` (D-066). The sentence around
   * it is the locale's: Farsi puts the name first.
   */
  const title = words.title(<span dir="auto">{accountName}</span>)

  return (
    <Dialog
      open={open}
      title={title}
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {common.delete.keep}
          </Button>
          <Button
            variant="danger"
            disabled={counts.data === null || deleting}
            onClick={() => void handleDelete()}
          >
            {deleting ? common.delete.deleting : words.button}
          </Button>
        </>
      }
    >
      {counts.loading && <p className={styles.line}>{common.delete.counting}</p>}

      {counts.data !== null && (
        <>
          {/* An account holding only reviews is not one where "only the account itself is deleted": the reviews' line says it. */}
          {(counts.data.reviews + counts.data.price_alerts + counts.data.contexts + counts.data.reminders + counts.data.tags + counts.data.moods + counts.data.day_ends + counts.data.pauses + counts.data.chart_levels + counts.data.executor_orders + counts.data.wait_tasks + counts.data.ai_days + counts.data.lessons + counts.data.routines === 0 || counts.data.cards > 0 || counts.data.images > 0) && <p className={styles.line}>{words.body(counts.data.cards, counts.data.images)}</p>}
          {counts.data.reviews > 0 && <p className={styles.line} data-delete-reviews>{words.reviews(counts.data.reviews)}</p>}
          {counts.data.price_alerts > 0 && <p className={styles.line} data-delete-price-alerts>{words.priceAlerts(counts.data.price_alerts)}</p>}
          {counts.data.contexts > 0 && <p className={styles.line} data-delete-contexts>{words.contexts(counts.data.contexts)}</p>}
          {counts.data.reminders > 0 && <p className={styles.line} data-delete-reminders>{words.reminders(counts.data.reminders)}</p>}
          {counts.data.tags > 0 && <p className={styles.line} data-delete-tags>{words.tags(counts.data.tags)}</p>}
          {counts.data.tagged_lessons > 0 && <p className={styles.line} data-delete-tagged-lessons>{words.taggedLessons(counts.data.tagged_lessons)}</p>}
          {counts.data.revisions > 0 && <p className={styles.line} data-delete-revisions>{words.revisions(counts.data.revisions)}</p>}
          {counts.data.moods > 0 && <p className={styles.line} data-delete-moods>{words.moods(counts.data.moods)}</p>}
          {counts.data.day_ends > 0 && <p className={styles.line} data-delete-day-ends>{words.dayEnds(counts.data.day_ends)}</p>}
          {counts.data.pauses > 0 && <p className={styles.line} data-delete-pauses>{words.pauses(counts.data.pauses)}</p>}
          {counts.data.chart_levels > 0 && <p className={styles.line} data-delete-chart-levels>{words.chartLevels(counts.data.chart_levels)}</p>}
          {counts.data.executor_orders > 0 && <p className={styles.line} data-delete-executor-orders>{words.executorOrders(counts.data.executor_orders)}</p>}
          {counts.data.settlements > 0 && <p className={styles.line} data-delete-settlements>{words.settlements(counts.data.settlements)}</p>}
          {counts.data.wait_tasks > 0 && <p className={styles.line} data-delete-wait-tasks>{words.waitTasks(counts.data.wait_tasks)}</p>}
          {counts.data.ai_days > 0 && <p className={styles.line} data-delete-ai-days>{words.aiDays(counts.data.ai_days)}</p>}
          {counts.data.lessons > 0 && <p className={styles.line} data-delete-lessons>{words.lessons(counts.data.lessons)}</p>}
          {counts.data.routines > 0 && <p className={styles.line} data-delete-routines>{words.routines(counts.data.routines)}</p>}
          {counts.data.live_orders > 0 && <p className={styles.warning} role="alert" data-delete-live-orders>{words.liveOrders(counts.data.live_orders)}</p>}
          <p className={styles.warning}>{common.delete.cannotUndo}</p>
        </>
      )}

      {/* The same dead end as `DeleteCardDialog`, and the same way out: without a retry a failed
          count left the Delete button disabled forever, in a dialog whose only other exit was
          "Keep it". */}
      {counts.error !== null && (
        <p className={styles.warning} role="alert">
          {common.delete.countError} {counts.error}{' '}
          <Button variant="ghost" size="sm" onClick={counts.reload}>
            {common.tryAgain}
          </Button>
        </p>
      )}
    </Dialog>
  )
}
