import { useState, type ReactNode } from 'react'

import { getCardKind, kindRecordedFrom } from '../../../../shared/card-kinds/index.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, Dialog } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { shortDayLabel } from '../../journal/month.ts'
import { getCardKindUi } from '../kinds/index.ts'
import { clockTime, instantDateOf } from '../time.ts'
import { deleteCardPermanently, readPermanentLoss, type PermanentLoss } from './api.ts'
import { DELETION_WORDS } from './locale/index.ts'
import styles from '../DeleteCardDialog.module.css'

/**
 * **Destroying a card that is already deleted** (14g, D-224) — the second of two deliberate acts, and the one that
 * cannot be taken back from inside the app.
 *
 * `DeleteCardDialog`'s standard, with more to say: the true counts, read from the server when this opens, and the
 * confirm button disabled until they arrive. What it states, each only when it is true:
 *
 * - the images, and that their files leave the disk;
 * - the cards recorded from this one — their link is cut by `ON DELETE SET NULL` and the column is write-once, so it
 *   can never be restored. Stated, not refused: he can destroy the trade first if that is what he means;
 * - for a kind that moves the balance, that it will not move — the soft delete already took it out (verified by
 *   `permanent-delete.integration.test.ts`, not assumed);
 * - how many kept backups still hold it — **counted**, because the number can be zero, and then it says so.
 *
 * Quiet on purpose: the friction is the two steps, not red. The confirm button says what it does in words.
 */
interface PermanentDeleteDialogProps {
  card: Card
  onCancel: () => void
  onDeleted: () => void
}

export function PermanentDeleteDialog({ card, onCancel, onDeleted }: PermanentDeleteDialogProps) {
  const loss = useResource((signal) => readPermanentLoss(card.id, signal), [card.id])
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const definition = getCardKind(card.kind)
  const kindLabel = useWords(getCardKindUi(card.kind).words).label
  const words = useWords(DELETION_WORDS).permanent
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()

  async function handleDelete(): Promise<void> {
    setDeleting(true)
    setError(null)
    try {
      await deleteCardPermanently(card.id)
      onDeleted()
    } catch (cause: unknown) {
      setError(errorText(cause, words.error))
      setDeleting(false)
    }
  }

  return (
    <Dialog
      open
      title={words.title(kindLabel)}
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {common.delete.keep}
          </Button>
          <Button variant="danger" disabled={loss.data === null || deleting} onClick={() => void handleDelete()}>
            {deleting ? common.delete.deleting : words.confirm}
          </Button>
        </>
      }
    >
      <p className={styles.subject}>
        <span className={styles.hashtag}>
          <bdi dir="ltr">{definition.hashtag}</bdi>
        </span>
        <span className={`${styles.time} tabular`}>{clockTime(card.occurred_at)}</span>
        <span className={styles.day}>{card.day}</span>
      </p>

      {card.body !== '' && (
        <p className={styles.body} dir="auto">
          {card.body}
        </p>
      )}

      {loss.loading && <p className={styles.line}>{common.delete.counting}</p>}
      {loss.data !== null && <LossLines loss={loss.data} card={card} />}

      {loss.error !== null && (
        <p className={styles.warning} role="alert">
          {common.delete.countError} {loss.error}{' '}
          <Button variant="ghost" size="sm" onClick={loss.reload}>
            {common.tryAgain}
          </Button>
        </p>
      )}

      {error !== null && (
        <p className={styles.warning} role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}

/**
 * "15 Sep at 08:00" off the instant's own digits (D-041), in the words of the language — and the raw string, never a
 * hole, if it does not read. The same shape as the backup panel's `takenAtLabel`, which lives in another feature.
 */
function takenOn(createdAt: string, say: (day: string, clock: string) => ReactNode): ReactNode {
  const day = shortDayLabel(instantDateOf(createdAt, ''))
  const clock = clockTime(createdAt)
  return day === '' || clock === '--:--' ? createdAt : say(day, clock)
}

function LossLines({ loss, card }: { loss: PermanentLoss; card: Card }) {
  const words = useWords(DELETION_WORDS).permanent
  const from = getCardKind(card.kind).hashtag
  // The kind recorded *from* this one — the registry's answer, never named here (ARCHITECTURE.md §3).
  const linked = kindRecordedFrom(card.kind)?.hashtag ?? null
  const { holding, kept, oldest } = loss.backups

  return (
    <>
      <p className={styles.line}>{words.images(loss.images)}</p>
      {linked !== null && loss.linked.live > 0 && <p className={styles.line}>{words.linked(loss.linked.live, linked, from)}</p>}
      {linked !== null && loss.linked.deleted > 0 && (
        <p className={styles.line}>{words.linkedDeleted(loss.linked.deleted, linked)}</p>
      )}
      {getCardKind(card.kind).affectsBalance && <p className={styles.line}>{words.balance}</p>}
      <p className={styles.line} data-backups-line>
        {oldest === null ? words.backupsNone : words.backupsHold(holding, kept, takenOn(oldest, words.takenAt))}
      </p>
    </>
  )
}
