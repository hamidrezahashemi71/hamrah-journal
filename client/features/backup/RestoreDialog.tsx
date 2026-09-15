import { useState } from 'react'

import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { Button, Dialog } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { restoreNewestBackup, type JournalCounts } from './api.ts'
import { takenAtLabel } from './labels.ts'
import { BACKUP_WORDS } from './locale/index.ts'
import styles from './RestoreDialog.module.css'

/** Where the restore keeps what it replaces — a path, the same in both languages. */
const PRE_RESTORE_FOLDER = 'data/backups/_pre-restore'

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
  const backupWords = useWords(BACKUP_WORDS)
  const words = backupWords.restoreDialog
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()

  async function handleRestore(): Promise<void> {
    setRestoring(true)
    setError(null)
    try {
      await restoreNewestBackup()
      onRestored()
    } catch (cause: unknown) {
      // The server's own sentence, not a status code: a refused restore says *why* — a missing
      // screenshot, a damaged file — and that is the whole difference between "try again" and
      // "that backup is not usable" (D-025). It stays English (D-159).
      setError(errorText(cause, words.error))
    } finally {
      setRestoring(false)
    }
  }

  return (
    <Dialog
      open={open}
      title={words.title(takenAtLabel(backup.created_at, backupWords.takenAt))}
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {common.cancel}
          </Button>
          <Button variant="danger" disabled={restoring} onClick={() => void handleRestore()}>
            {restoring ? words.restoring : words.confirm}
          </Button>
        </>
      }
    >
      <p className={styles.line}>{words.replaces()}</p>

      <dl className={styles.compare}>
        <div className={styles.side}>
          <dt className={styles.sideLabel}>{words.deletedNow}</dt>
          <dd className={styles.sideValue}>{words.counts(journal)}</dd>
        </div>
        <div className={styles.side}>
          <dt className={styles.sideLabel}>{words.putBack}</dt>
          <dd className={styles.sideValue}>{words.counts(backup)}</dd>
        </div>
      </dl>

      {/* Not a softening of the warning — a true statement that changes what the decision costs.
          The restore takes its own snapshot first, so this is reversible in fact and it would be
          dishonest not to say so. */}
      <p className={styles.note}>
        {words.note(
          <span className={styles.path} dir="ltr">
            {PRE_RESTORE_FOLDER}
          </span>,
        )}
      </p>

      {error !== null && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}
