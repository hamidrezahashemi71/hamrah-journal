import { useWords } from '../../app/locale/useWords.ts'
import { Toolbar } from '../../design/index.ts'
import { BackupPanel } from './BackupPanel.tsx'
import { BACKUP_WORDS } from './locale/index.ts'
import styles from './BackupsPage.module.css'

/**
 * **Backup and restore, on a page of their own** (UX-3 item 4, D-437) — `#/backups`, the sidebar's item. Until now the
 * panel sat under the list on the accounts screen and the sidebar linked back to it there; the owner asked for that
 * screen to hold accounts only.
 *
 * The panel is the same one, handed `open`: this page is about nothing else, so it arrives unfolded, and a failed daily
 * backup still holds it open (D-364). `onRestored` goes up to the shell — a restore replaces every account, and the
 * sidebar's switcher is the one thing on this screen that lists them.
 */
export function BackupsPage({ onRestored }: { onRestored: () => void }) {
  const words = useWords(BACKUP_WORDS)

  return (
    <div className={styles.page}>
      <Toolbar title={words.title} />
      <div className={styles.body}>
        <BackupPanel onRestored={onRestored} open />
      </div>
    </div>
  )
}
