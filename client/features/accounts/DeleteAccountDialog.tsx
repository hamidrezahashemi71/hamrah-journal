import { useState } from 'react'

import { Button, Dialog } from '../../design/index.ts'
import { useResource } from '../../app/useResource.ts'
import { deleteAccount, readAccountCounts } from './api.ts'
import styles from './DeleteAccountDialog.module.css'

/**
 * The confirmation for a destructive action, which must state the TRUE child counts
 * (CLAUDE.md rule 6, SPEC.md §5) — never a generic "Are you sure?".
 *
 * The counts are read from the server when the dialog opens rather than passed in from a list
 * that may be minutes stale, because the whole value of this dialog is that the number is right.
 * Until they arrive the confirm button stays disabled: offering to delete before knowing what
 * would be deleted is the thing this is meant to prevent.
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
  const [error, setError] = useState<string | null>(null)

  async function handleDelete(): Promise<void> {
    setDeleting(true)
    setError(null)
    try {
      await deleteAccount(accountId)
      onDeleted()
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Could not delete the account.')
    } finally {
      setDeleting(false)
    }
  }

  /*
   * The name is the only user-entered part of the heading, so it is the only part that decides its
   * own direction. On the whole string `dir="auto"` would have resolved against the `D` of
   * "Delete" and never reached the name — and as a template string there was no element to put the
   * attribute on at all, which is why `Dialog.title` became a `ReactNode` (D-066).
   */
  const title = (
    <>
      Delete <span dir="auto">{accountName}</span>?
    </>
  )

  return (
    <Dialog
      open={open}
      title={title}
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
            {deleting ? 'Deleting…' : 'Delete account'}
          </Button>
        </>
      }
    >
      {counts.loading && <p className={styles.line}>Counting what this would remove…</p>}

      {counts.data !== null && (
        <>
          <p className={styles.line}>
            This deletes <strong>{describe(counts.data.cards, 'card')}</strong> and{' '}
            <strong>{describe(counts.data.images, 'image')}</strong>, including the image files on
            disk.
          </p>
          <p className={styles.warning}>This cannot be undone.</p>
        </>
      )}

      {/* The same dead end as `DeleteCardDialog`, and the same way out: without a retry a failed
          count left the Delete button disabled forever, in a dialog whose only other exit was
          "Keep it". */}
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

/** "1 card" / "2 cards" / "no cards" — the counts are the point, so they read as language. */
function describe(count: number, noun: string): string {
  if (count === 0) return `no ${noun}s`
  return `${String(count)} ${noun}${count === 1 ? '' : 's'}`
}
