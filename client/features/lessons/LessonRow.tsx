import { TRIGGER_LABELS } from '../../../shared/lessons/triggers.ts'
import type { Lesson, LessonStatus } from '../../../shared/schemas/lesson.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { Button, IconButton } from '../../design/index.ts'
import { TIPS_WORDS } from '../tips/locale/index.ts'
import { LESSONS_WORDS } from './locale/index.ts'
import styles from './Lessons.module.css'

/** A source that is a web address is a link; a book, a minute or a file is its words. */
const isLink = (ref: string): boolean => /^https?:\/\/\S+$/.test(ref)

/**
 * **One lesson of the library** (MENTOR-1A, spec §5): his words first, then one quiet line — its status when not
 * active, «mentor · kind», strength or weakness in words, ★ when pinned, its triggers, its source, where it was promoted
 * from. Every state is a word (law 1). A DRAFT takes «فعال کردن» and «بایگانی», one press each (S2, D-918); every row
 * takes its edit. Drawn from data alone, so `lessons-render.test.ts` reads it as markup.
 */
export function LessonRow({ lesson, busy, shown, onEdit, onStatus }: {
  lesson: Lesson
  busy: boolean
  /** How often it was shown as a tip and marked useful (MENTOR-1B, R3) — absent: never shown. Descriptive only. */
  shown?: { readonly shown: number; readonly useful: number } | undefined
  onEdit: () => void
  onStatus: (status: Extract<LessonStatus, 'ACTIVE' | 'ARCHIVED'>) => void
}) {
  const words = useWords(LESSONS_WORDS)
  const tipWords = useWords(TIPS_WORDS).lessons
  const language = useLanguage()
  return (
    <li className={styles.row} data-lesson-id={lesson.id} data-lesson-status={lesson.status}>
      <p className={styles.text} dir="auto" data-lesson-row-text>{lesson.text_fa}</p>
      <div className={styles.meta}>
        {lesson.status !== 'ACTIVE' && <span className={styles.status} data-lesson-state>{words.statuses[lesson.status]}</span>}
        <span className={styles.chip} data-lesson-mentor-kind><bdi dir="auto">{lesson.mentor}</bdi> · {words.sourceKinds[lesson.source_kind]}</span>
        <span data-lesson-polarity={lesson.polarity}>{words.polarities[lesson.polarity]}</span>
        {lesson.pinned && <span data-lesson-pinned-mark>★ {words.row.pinned}</span>}
        {lesson.triggers.map((code) => <span key={code} className={styles.chip} data-lesson-trigger-chip={code}>{TRIGGER_LABELS[code][language]}</span>)}
        {lesson.source_ref !== null && (isLink(lesson.source_ref)
          ? <a className={styles.ref} href={lesson.source_ref} target="_blank" rel="noreferrer" dir="ltr">{lesson.source_ref}</a>
          : <bdi className={styles.ref} dir="auto">{lesson.source_ref}</bdi>)}
        {lesson.from_card_id !== null && <span data-lesson-from-card>{words.row.fromCard}</span>}
        {lesson.from_day_review !== null && <span data-lesson-from-review>{words.row.fromReview(lesson.from_day_review)}</span>}
        {shown !== undefined && <span className="tabular" data-lesson-shown>{tipWords.row(shown.shown, shown.useful)}</span>}
      </div>
      <div className={styles.actions}>
        {lesson.status === 'DRAFT' && (
          <>
            <Button variant="secondary" size="sm" disabled={busy} data-lesson-activate onClick={() => { onStatus('ACTIVE') }}>{words.row.activate}</Button>
            <Button variant="ghost" size="sm" disabled={busy} data-lesson-archive onClick={() => { onStatus('ARCHIVED') }}>{words.row.archive}</Button>
          </>
        )}
        <IconButton icon="edit" label={words.row.edit} data-lesson-edit onClick={onEdit} />
      </div>
    </li>
  )
}
