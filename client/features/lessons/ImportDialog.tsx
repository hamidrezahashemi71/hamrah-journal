import { useRef, useState, type ReactNode } from 'react'

import type { LessonImportSkip } from '../../../shared/schemas/lesson.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { Button, Dialog, useToast } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { importLessons, type ImportOutcome } from './api.ts'
import type { Why } from './locale/en.ts'
import { LESSONS_WORDS } from './locale/index.ts'
import { SEED_COUNT, SEED_FILES } from './seeds.ts'
import styles from './Lessons.module.css'

/**
 * **«وارد کردن…»** (MENTOR-1A, spec §5 "Import"; D-917) — the bundled suggested lessons in one press, or markdown files
 * he picks, read here and posted as text. Every lesson lands a DRAFT. What the press did is a toast; what it leaves —
 * the count, the lines left out because the library holds them, or the lines to fix when nothing was imported — is said
 * here, inline (D-818), until he closes the dialog.
 */
export function ImportDialog({ initial = null, onClose }: { initial?: ImportOutcome | null; onClose: () => void }) {
  const words = useWords(LESSONS_WORDS)
  const common = useWords(COMMON_WORDS)
  const { busy, outcome, run } = useLessonImport(initial)
  const say = useToast()
  const picker = useRef<HTMLInputElement>(null)

  async function picked(list: FileList | null): Promise<void> {
    if (list === null || list.length === 0) return
    let files: { name: string; text: string }[]
    try {
      files = await Promise.all([...list].map(async (file) => ({ name: file.name, text: await file.text() })))
    } catch {
      return void say({ key: 'lesson-import', tone: 'error', text: words.importDialog.notRead })
    }
    await run(files)
  }

  return (
    <Dialog open title={words.importDialog.title} onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>{common.close}</Button>}>
      <div className={styles.import} data-lesson-import>
        <div>
          <Button variant="primary" disabled={busy} data-lesson-seeds onClick={() => { void run(SEED_FILES) }}>{words.seeds(SEED_COUNT)}</Button>
          <p className={styles.muted}>{words.importDialog.seedsHint}</p>
        </div>
        <div>
          <Button variant="secondary" disabled={busy} onClick={() => { picker.current?.click() }}>{words.importDialog.pick}</Button>
          <input
            ref={picker} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" multiple hidden data-lesson-file
            onChange={(event) => { void picked(event.target.files); event.target.value = '' }}
          />
          <p className={styles.muted}>{words.importDialog.format}</p>
        </div>
        {outcome !== null && <ImportLines outcome={outcome} />}
      </div>
    </Dialog>
  )
}

/** An import press: the request, its toast, and what it left to be said on the page. */
export function useLessonImport(initial: ImportOutcome | null = null) {
  const words = useWords(LESSONS_WORDS)
  const say = useToast()
  const errorText = useErrorText()
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<ImportOutcome | null>(initial)

  async function run(files: readonly { readonly name: string; readonly text: string }[]): Promise<ImportOutcome | null> {
    setBusy(true)
    try {
      const result = await importLessons(files)
      setOutcome(result)
      if (result.result === 'imported') say({ key: 'lesson-import', tone: 'success', text: words.importDialog.imported(result.answer.imported, result.answer.skipped.length) })
      return result
    } catch (cause: unknown) {
      say({ key: 'lesson-import', tone: 'error', text: words.importDialog.notImported(errorText(cause, '')) })
      return null
    } finally {
      setBusy(false)
    }
  }
  return { busy, outcome, run }
}

/** The lines left out, by file: «spec-seeds.md, lines 9, 17». */
function skippedByFile(skipped: readonly LessonImportSkip[]): [string, string][] {
  const files = new Map<string, number[]>()
  for (const skip of skipped) files.set(skip.file, [...(files.get(skip.file) ?? []), skip.line])
  return [...files].map(([file, lines]) => [file, lines.join(', ')])
}

/** What an import left behind — a state, so it stays on the page (D-818). */
export function ImportLines({ outcome }: { outcome: ImportOutcome }) {
  const words = useWords(LESSONS_WORDS)
  if (outcome.result === 'refused') {
    return (
      <div role="alert" data-lesson-import-refused>
        <p className={styles.error}>{words.importDialog.refused}</p>
        <ul className={styles.lines}>
          {outcome.errors.map((error) => {
            const why: (error: Why) => ReactNode = words.importDialog.errors[error.code]
            return <li key={`${error.file}/${String(error.line)}/${error.code}/${error.value}`} data-import-error={error.code}>{words.importDialog.at(error.file, error.line)}: {why(error)}</li>
          })}
        </ul>
      </div>
    )
  }
  return (
    <div role="status" data-lesson-import-done={outcome.answer.imported}>
      <p className={styles.muted}>{words.importDialog.imported(outcome.answer.imported, outcome.answer.skipped.length)}</p>
      {skippedByFile(outcome.answer.skipped).map(([file, lines]) => <p key={file} className={styles.muted}>{words.importDialog.skippedIn(file, lines)}</p>)}
    </div>
  )
}
