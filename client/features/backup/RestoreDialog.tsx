import { useState } from 'react'

import { Button, Dialog } from '../../design/index.ts'
import { restoreNewestBackup, type JournalCounts } from './api.ts'
import { describe, takenAtLabel } from './labels.ts'
import styles from './RestoreDialog.module.css'

/**
 * The confirmation for the most destructive action in the application.
 *
 * Deleting an account takes one account. This takes **everything** — so it states true counts on
 * both sides (CLAUDE.md rule 6, SPEC.md §5) and it is explicit that the two numbers are different
 * things: what goes, and what comes back. A single "are you sure?" here would be the app declining
 * to say what it was about to do.
 *
 * Both sets of counts come from the server's own read of the two journals, taken when the panel
 * loaded, never assembled from what the list happens to be holding. The same reasoning as
 * `DeleteAccountDialog`: the entire value of a confirmation is that its numbers are right.
 *
 * `dismiss` is left at `backdrop`: the whole content is a question, so clicking away is plainly
 * "no" (D-068). Nothing is typed here that a stray click could destroy.
 */
interface RestoreDialogProps {
  open: boolean
  backup: { name: string; created_at: string } & JournalCounts
  journal: JournalCounts
  onCancel: () => void
  onRestored: () => void
}

export function RestoreDialog({ open, backup, journal, onCancel, onRestored }: RestoreDialogProps) {
  const [restoring, setRestoring] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleRestore(): Promise<void> {
    setRestoring(true)
    setError(null)
    try {
      await restoreNewestBackup()
      onRestored()
    } catch (cause: unknown) {
      // The server's own sentence, not a status code: a refused restore says *why* — a missing
      // screenshot, a damaged file — and that is the whole difference between "try again" and
      // "that backup is not usable" (D-025).
      setError(cause instanceof Error ? cause.message : 'Could not restore the backup.')
    } finally {
      setRestoring(false)
    }
  }

  return (
    <Dialog
      open={open}
      title={`Restore the backup from ${takenAtLabel(backup.created_at)}?`}
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" disabled={restoring} onClick={() => void handleRestore()}>
            {restoring ? 'Restoring…' : 'Replace the journal'}
          </Button>
        </>
      }
    >
      <p className={styles.line}>
        This <strong>replaces everything</strong> in the journal.
      </p>

      <dl className={styles.compare}>
        <div className={styles.side}>
          <dt className={styles.sideLabel}>Deleted now</dt>
          <dd className={styles.sideValue}>
            {describe(journal.accounts, 'account')}, {describe(journal.cards, 'card')},{' '}
            {describe(journal.images, 'screenshot')}
          </dd>
        </div>
        <div className={styles.side}>
          <dt className={styles.sideLabel}>Put back</dt>
          <dd className={styles.sideValue}>
            {describe(backup.accounts, 'account')}, {describe(backup.cards, 'card')},{' '}
            {describe(backup.images, 'screenshot')}
          </dd>
        </div>
      </dl>

      {/* Not a softening of the warning — a true statement that changes what the decision costs.
          The restore takes its own snapshot first, so this is reversible in fact and it would be
          dishonest not to say so. */}
      <p className={styles.note}>
        A copy of the journal as it is now is saved first, in{' '}
        <span className={styles.path}>data/backups/_pre-restore</span>.
      </p>

      {error !== null && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}
