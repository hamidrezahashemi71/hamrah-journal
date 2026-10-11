import { useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Button, Dialog } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { archiveAccount } from './api.ts'
import { ACCOUNTS_WORDS } from './locale/index.ts'
import styles from './DeleteAccountDialog.module.css'

/**
 * **Archiving asks first** (UX-3 item 6, D-439) — the pattern of `DeleteAccountDialog`, for an action that is its
 * opposite in weight. Until now one press archived, on the reasoning that it is reversible (D-366); the owner asked for
 * the question anyway: the button sits between Edit and Delete, and an account that leaves the list and the switcher
 * by a slip is a surprise even when nothing is lost.
 *
 * **No counts, and no "cannot be undone"**: nothing is removed, so CLAUDE.md rule 6 has nothing to state — the body
 * says where the account goes and that it comes back. Putting it back, on `#/archived`, stays one press.
 *
 * A failed archive is said here and the dialog stays, so the answer is never somewhere he is not looking.
 */
interface ArchiveAccountDialogProps {
  accountId: string
  accountName: string
  onCancel: () => void
  onArchived: () => void
}

export function ArchiveAccountDialog({ accountId, accountName, onCancel, onArchived }: ArchiveAccountDialogProps) {
  const [archiving, setArchiving] = useState(false)
  const [failed, setFailed] = useState(false)
  const words = useWords(ACCOUNTS_WORDS)
  const common = useWords(COMMON_WORDS)

  async function handleArchive(): Promise<void> {
    setArchiving(true)
    setFailed(false)
    try {
      await archiveAccount(accountId)
      onArchived()
    } catch {
      setFailed(true)
    } finally {
      setArchiving(false)
    }
  }

  return (
    <Dialog
      open
      // His own text decides its own direction, and nothing else in the heading does (D-066).
      title={words.archive.title(<span dir="auto">{accountName}</span>)}
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {common.cancel}
          </Button>
          <Button variant="primary" disabled={archiving} data-archive-confirm onClick={() => void handleArchive()}>
            {words.archive.button}
          </Button>
        </>
      }
    >
      <p className={styles.line}>{words.archive.body}</p>
      {failed && (
        <p className={styles.warning} role="alert">
          {words.row.archiveError}
        </p>
      )}
    </Dialog>
  )
}
