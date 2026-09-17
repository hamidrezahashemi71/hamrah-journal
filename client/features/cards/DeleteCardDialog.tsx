import { useState } from 'react'

import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Dialog } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { deleteCard, readCardCounts } from './api.ts'
import { getCardKindUi } from './kinds/index.ts'
import { CARDS_WORDS } from './locale/index.ts'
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
  const kindLabel = useWords(getCardKindUi(card.kind).words).label
  const words = useWords(CARDS_WORDS)
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()

  async function handleDelete(): Promise<void> {
    setDeleting(true)
    setError(null)
    try {
      await deleteCard(card.id)
      onDeleted()
    } catch (cause: unknown) {
      setError(errorText(cause, words.delete.error))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Dialog
      open
      title={words.kinds.deleteTitle(kindLabel)}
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
            {deleting ? common.delete.deleting : words.delete.button}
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

      {counts.loading && <p className={styles.line}>{common.delete.counting}</p>}

      {counts.data !== null && (
        <>
          {/* With no images it says so plainly — "and no images, including the image files on disk"
              was the owner's correction, made to the English to match its Farsi (D-162). */}
          <p className={styles.line}>{words.delete.body(counts.data.images)}</p>
          {/* Not `common.delete.cannotUndo` since 14e: a card's delete can be taken back, an account's cannot (D-218). */}
          <p className={styles.warning}>{words.delete.restorable(counts.data.images)}</p>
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
          {common.delete.countError} {counts.error}{' '}
          <Button variant="ghost" size="sm" onClick={counts.reload}>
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
