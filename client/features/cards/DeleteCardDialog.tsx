import { useState } from 'react'

import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Dialog } from '../../design/index.ts'
import { deleteCard, readCardCounts } from './api.ts'
import { clockTime } from './time.ts'
import styles from './DeleteCardDialog.module.css'

/**
 * The confirmation for deleting a card, stating the TRUE child counts (CLAUDE.md rule 6,
 * SPEC.md §5) — never a generic "Are you sure?".
 *
 * **The count is read from the server even though it is zero for every card today.** Images
 * arrive tomorrow. A hardcoded "0", or a sentence that leaves images out because there are none
 * yet, is a retrofit waiting to be forgotten — and nothing would fail to remind anyone. So the
 * plumbing is real now: correct at zero today, correct at three tomorrow, with no edit here.
 *
 * The counts are read when the dialog opens rather than passed in from a list that may be
 * minutes stale, because the whole value of this dialog is that the number is right. Until they
 * arrive the confirm button stays disabled: offering to delete before knowing what would be
 * deleted is the thing this exists to prevent.
 */
interface DeleteCardDialogProps {
  card: Card
  onCancel: () => void
  onDeleted: () => void
}

export function DeleteCardDialog({ card, onCancel, onDeleted }: DeleteCardDialogProps) {
  const counts = useResource((signal) => readCardCounts(card.id, signal), [card.id])
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const definition = getCardKind(card.kind)

  async function handleDelete(): Promise<void> {
    setDeleting(true)
    setError(null)
    try {
      await deleteCard(card.id)
      onDeleted()
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Could not delete the card.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Dialog
      open
      title={`Delete this ${definition.label.toLowerCase()}?`}
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Keep it
          </Button>
          <Button
            variant="danger"
            disabled={counts.data === null || deleting}
            onClick={() => void handleDelete()}
          >
            {deleting ? 'Deleting…' : 'Delete card'}
          </Button>
        </>
      }
    >
      {/* Which card, in its own words — a confirmation that does not show what it is about is
          asking someone to trust that the right row was clicked. */}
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

      {counts.loading && <p className={styles.line}>Counting what this would remove…</p>}

      {counts.data !== null && (
        <>
          <p className={styles.line}>
            This deletes the card and <strong>{describe(counts.data.images, 'image')}</strong>,
            including the image files on disk.
          </p>
          <p className={styles.warning}>This cannot be undone.</p>
        </>
      )}

      {/*
        **A dead end until day 9.** The confirm button gates on `counts.data === null`, so a failed
        count left it disabled forever with no way to try again: the dialog could not do the one
        thing it exists for, and never said so — the only exit was "Keep it".

        That is the right default (never offer to delete before knowing what would go with it), but
        it needs a way out. Retrying is the way out, and the sentence now says so.
      */}
      {counts.error !== null && (
        <p className={styles.warning} role="alert">
          Could not count what this would remove: {counts.error}{' '}
          <Button variant="ghost" size="sm" onClick={counts.reload}>
            Try again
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

/** "1 image" / "2 images" / "no images" — the counts are the point, so they read as language. */
function describe(count: number, noun: string): string {
  if (count === 0) return `no ${noun}s`
  return `${String(count)} ${noun}${count === 1 ? '' : 's'}`
}
