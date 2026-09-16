import { useId } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { isReadable, type BackupEntry, type ReadableBackup } from './api.ts'
import { takenAtLabel } from './labels.ts'
import { BACKUP_WORDS } from './locale/index.ts'
import styles from './BackupList.module.css'

/**
 * **The backups he can go back to, one row each, newest first** (14d, D-214).
 *
 * Each row says what the backup holds — accounts, cards, screenshots — because that is how two days
 * are told apart: "the one before the 12 cards became 3". And whether it was automatic, because the
 * automatic ones are the ones taken without him looking.
 *
 * Dense, like the rest of the screen (UX rule 9): seven rows of one line. A damaged backup keeps its
 * row, says so, and offers nothing — hiding it would make a problem look like a shorter list.
 */
export function BackupList({
  entries,
  onChoose,
}: {
  entries: readonly BackupEntry[]
  onChoose: (backup: ReadableBackup) => void
}) {
  const words = useWords(BACKUP_WORDS)
  const idPrefix = useId()

  return (
    <ol className={styles.list} aria-label={words.list}>
      {entries.map((entry, index) => {
        const whenId = `${idPrefix}-${String(index)}`

        if (!isReadable(entry)) {
          return (
            <li key={entry.name} className={styles.row}>
              <span className={styles.when} dir="ltr">
                {entry.name}
              </span>
              <span className={styles.damaged} title={entry.damaged}>
                {words.damaged}
              </span>
            </li>
          )
        }

        return (
          <li key={entry.name} className={styles.row}>
            <span className={`${styles.when} tabular`} id={whenId}>
              {takenAtLabel(entry.created_at, words.takenAt)}
            </span>
            <span className={styles.trigger}>{entry.trigger === 'daily' ? words.automatic : words.manual}</span>
            <span className={styles.counts}>{words.restoreDialog.counts(entry)}</span>
            <Button
              variant="ghost"
              size="sm"
              aria-describedby={whenId}
              onClick={() => { onChoose(entry) }}
            >
              {words.restore}
            </Button>
          </li>
        )
      })}
    </ol>
  )
}
