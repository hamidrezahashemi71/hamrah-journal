import { useState } from 'react'

import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { RestoreDialog } from './RestoreDialog.tsx'
import { readBackupState, takeBackup, type BackupResult } from './api.ts'
import { takenAtLabel } from './labels.ts'
import { BACKUP_WORDS } from './locale/index.ts'
import styles from './BackupPanel.module.css'

/** Folder names, the same in both languages — paths are not words. */
const BACKUPS_FOLDER = 'data/backups'
const DATA_FOLDER = 'data'

/**
 * Backup and restore (SPEC.md §2), on the accounts screen — the one page that is about the
 * journal as a whole rather than about one account's month.
 *
 * Two controls and one sentence. This is not a backup manager: there is no list of past
 * snapshots and no picker, because restore always takes the newest and a chooser would be a
 * second feature wearing this one's name (`scope-warden`).
 *
 * The sentence under the buttons is doing real work. A person who has taken a backup reasonably
 * believes their journal is safe; these backups live *inside* `data/`, so they survive a mistake
 * in the app and not a lost drive. Leaving that to be inferred would be the kind of quiet
 * over-promise that is only discovered on the day it matters.
 */
export function BackupPanel({ onRestored }: { onRestored: () => void }) {
  const state = useResource(readBackupState, [])
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<BackupResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)
  const words = useWords(BACKUP_WORDS)
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()

  async function handleBackup(): Promise<void> {
    setSaving(true)
    setError(null)
    try {
      setSaved(await takeBackup())
      state.reload()
    } catch (cause: unknown) {
      setError(errorText(cause, words.writeError))
    } finally {
      setSaving(false)
    }
  }

  const backup = state.data?.backup ?? null

  return (
    <section className={styles.panel} aria-labelledby="backup-heading">
      <div className={styles.header}>
        <h2 className={styles.title} id="backup-heading">
          {words.title}
        </h2>

        <div className={styles.actions}>
          <Button variant="secondary" disabled={saving} onClick={() => void handleBackup()}>
            {saving ? words.saving : words.now}
          </Button>
          {/* Offered only when there is something to restore. A button that exists in order to
              explain that it cannot work is worse than no button. */}
          {backup !== null && (
            <Button variant="ghost" onClick={() => { setRestoring(true) }}>
              {words.restore}
            </Button>
          )}
        </div>
      </div>

      <p className={styles.status}>
        {state.loading && words.checking}

        {!state.loading && backup === null && words.none}

        {/* The time isolates its own figures (`takenAt`), so the span only sets the digits' width. */}
        {backup !== null &&
          words.last(<span className="tabular">{takenAtLabel(backup.created_at, words.takenAt)}</span>, backup)}
      </p>

      {/*
        The limit, said plainly rather than left to be assumed. `data/backups/` is inside the
        data folder, so this is protection against a mistake in the app — a wrong delete — and
        not against the disk. The off-machine backup is copying the folder, and saying which
        folder makes that actionable rather than a vague warning.
      */}
      <p className={styles.note}>
        {words.note(
          <span className={styles.path} dir="ltr">
            {BACKUPS_FOLDER}
          </span>,
          <span className={styles.path} dir="ltr">
            {DATA_FOLDER}
          </span>,
        )}
      </p>

      {saved !== null && (
        <p className={styles.done} role="status">
          {words.saved(saved)}
        </p>
      )}

      {error !== null && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {state.error !== null && (
        <p className={styles.error} role="alert">
          {words.checkError} {state.error}{' '}
          <Button variant="ghost" size="sm" onClick={state.reload}>
            {common.tryAgain}
          </Button>
        </p>
      )}

      {restoring && backup !== null && (
        <RestoreDialog
          open
          backup={backup}
          journal={state.data?.journal ?? { accounts: 0, cards: 0, images: 0 }}
          onCancel={() => { setRestoring(false) }}
          onRestored={() => {
            setRestoring(false)
            setSaved(null)
            state.reload()
            onRestored()
          }}
        />
      )}
    </section>
  )
}
