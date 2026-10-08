import * as Collapsible from '@radix-ui/react-collapsible'
import { useDirection } from '@radix-ui/react-direction'
import { useState } from 'react'

import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { BackupList } from './BackupList.tsx'
import { RestoreDialog } from './RestoreDialog.tsx'
import {
  isReadable,
  readBackupList,
  readBackupState,
  readStorage,
  takeBackup,
  type BackupList as BackupListData,
  type BackupOutcome,
  type ReadableBackup,
} from './api.ts'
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
 * **Since 14d the journal backs itself up** with the first change of each day, and this panel is where
 * that is said: one quiet line, never a toast (D-212). Restore picks from the list of kept backups
 * rather than taking the newest (D-214), because an automatic backup can hold a mistake nobody saw.
 *
 * The sentence about the folder is doing real work. A person who has backups reasonably believes their
 * journal is safe; these live *inside* `data/`, so they survive a mistake in the app and not a lost
 * drive. Leaving that to be inferred would be the kind of quiet over-promise that is only discovered on
 * the day it matters.
 *
 * **Folded by default since UX-1 (item 3, D-364)** — it was the loudest thing on a screen about accounts. The header
 * line stays: the chevron, the title, the last backup with its counts, and "Back up now". Unfolding shows the rest, and
 * restore is still two presses to its dialog (unfold, then the backup's Restore). **A problem is never folded away**:
 * a failed daily backup or a list that could not be read holds it open, and what a press said shows either way.
 * `open` is the sidebar's Backups link (`#/accounts?backups`), which arrives unfolded.
 */
export function BackupPanel({ onRestored, open: openFromLink = false }: { onRestored: () => void; open?: boolean }) {
  const state = useResource(readBackupState, [])
  const list = useResource(readBackupList, [])
  const storage = useResource(readStorage, [])
  const [saving, setSaving] = useState(false)
  /** What the last press did — a folder written, or the newest already holding this journal (21C). */
  const [saved, setSaved] = useState<BackupOutcome | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [chosen, setChosen] = useState<ReadableBackup | null>(null)
  const [unfolded, setUnfolded] = useState(openFromLink)
  // Folded, the chevron points the way the line runs — `CardShell`'s rule, from the one value `<html dir>` comes from.
  const rtl = useDirection() === 'rtl'
  const words = useWords(BACKUP_WORDS)
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()

  function reload(): void {
    state.reload()
    list.reload()
    storage.reload()
  }

  async function handleBackup(): Promise<void> {
    setSaving(true)
    setError(null)
    try {
      setSaved(await takeBackup())
      reload()
    } catch (cause: unknown) {
      setError(errorText(cause, words.writeError))
    } finally {
      setSaving(false)
    }
  }

  const backup = state.data?.backup ?? null
  const loadError = state.error ?? list.error
  /** Something he must see: it holds the panel open whatever was pressed (D-364). */
  const problem = loadError !== null || (list.data?.daily.enabled === true && list.data.daily.failure !== null)
  const open = unfolded || problem

  return (
    <Collapsible.Root open={open} onOpenChange={setUnfolded} asChild>
      <section className={styles.panel} aria-labelledby="backup-heading" data-backup-panel={open ? 'open' : 'folded'}>
        <div className={styles.header}>
          {/* The heading holds the toggle — the accordion pattern — so the title is what he presses to unfold it. */}
          <h2 className={styles.title} id="backup-heading">
            <Collapsible.Trigger className={styles.toggle} disabled={problem}>
              <span className={styles.chevron} aria-hidden="true">{open ? '▾' : rtl ? '◂' : '▸'}</span>
              {words.title}
            </Collapsible.Trigger>
          </h2>

          <p className={styles.status}>
            {state.loading && words.checking}

            {!state.loading && backup === null && words.none}

            {/* The time isolates its own figures (`takenAt`), so the span only sets the digits' width. */}
            {backup !== null &&
              words.last(<span className="tabular">{takenAtLabel(backup.created_at, words.takenAt)}</span>, backup)}
          </p>

          <div className={styles.actions}>
            <Button variant="ghost" size="sm" disabled={saving} onClick={() => void handleBackup()}>
              {saving ? words.saving : words.now}
            </Button>
          </div>
        </div>

        <Collapsible.Content className={styles.content}>
      {list.data !== null && <DailyLine data={list.data} />}

      {list.data !== null && list.data.backups.length > 0 && (
        <BackupList entries={list.data.backups} onChoose={setChosen} />
      )}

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

      {storage.data !== null && (
        <p className={styles.note} data-storage-line>
          {words.storage(sizeLabel(storage.data.bytes), storage.data.deletedCards)}
        </p>
      )}
        </Collapsible.Content>

      {/*
        **A press that wrote nothing says so, and says when the copy that already holds it was taken**
        (21C). `styles.done` either way: nothing went wrong, and the journal is backed up — which is the
        thing he pressed the button to find out.
      */}
      {saved !== null && (
        <p className={styles.done} role="status">
          {saved.written
            ? words.saved(saved.result)
            : words.unchanged(
                <span className="tabular">{takenAtLabel(saved.latest.created_at, words.takenAt)}</span>,
              )}
        </p>
      )}

      {error !== null && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {loadError !== null && (
        <p className={styles.error} role="alert">
          {words.checkError} {loadError}{' '}
          <Button variant="ghost" size="sm" onClick={reload}>
            {common.tryAgain}
          </Button>
        </p>
      )}

      {chosen !== null && (
        <RestoreDialog
          open
          backup={chosen}
          journal={state.data?.journal ?? { accounts: 0, cards: 0, images: 0 }}
          onCancel={() => { setChosen(null) }}
          onRestored={() => {
            setChosen(null)
            setSaved(null)
            reload()
            onRestored()
          }}
        />
      )}
      </section>
    </Collapsible.Root>
  )
}

const BYTES_PER_MB = 1024 * 1024

/**
 * "42.1 MB" — one decimal, for a figure he only needs roughly (14g §6). Built from whole tenths, as `formatMinor` builds
 * money, so the digits are Latin in both languages and never pass through a locale (PHASE3 spec §2).
 */
function sizeLabel(bytes: number): string {
  const tenths = Math.round((bytes * 10) / BYTES_PER_MB)
  return `${String(Math.floor(tenths / 10))}.${String(tenths % 10)} MB`
}

/**
 * When the journal last backed itself up, and how many are kept — something to look at when he
 * wonders, never something that interrupts (D-212). A failure is said here, quietly, with the server's
 * own reason; the entry that caused the attempt was saved regardless.
 */
function DailyLine({ data }: { data: BackupListData }) {
  const words = useWords(BACKUP_WORDS)
  if (!data.daily.enabled) return null

  const lastDaily = data.backups.filter(isReadable).find((entry) => entry.trigger === 'daily')
  const failure = data.daily.failure

  return (
    <>
      <p className={styles.note}>
        {lastDaily === undefined
          ? words.dailyNone(data.kept)
          : words.daily(<span className="tabular">{takenAtLabel(lastDaily.created_at, words.takenAt)}</span>, data.kept)}
      </p>
      {failure !== null && (
        <p className={styles.warning}>
          {words.dailyFailed(<span className="tabular">{takenAtLabel(failure.at, words.takenAt)}</span>)}{' '}
          <span className={styles.reason} dir="ltr">
            {failure.message}
          </span>
        </p>
      )}
    </>
  )
}
