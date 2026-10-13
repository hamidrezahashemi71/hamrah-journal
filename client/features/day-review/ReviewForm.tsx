import { useState, type KeyboardEvent, type ReactNode } from 'react'

import type { DayReviewAnswers } from '../../../shared/schemas/day-review.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Field, Select, TextInput } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { DAY_REVIEW_WORDS } from './locale/index.ts'
import { answersOf, charactersLeft, draftKey, forgetDraft, readDraft, writeDraft, type ReviewTexts } from './reviewDraft.ts'
import styles from './DayReview.module.css'

const RATINGS = ['1', '2', '3', '4', '5'] as const
const storage = (): Storage => window.localStorage

interface ReviewFormProps {
  accountId: string
  day: string
  /** What the boxes open with: empty for a new review, the saved answers for an edit. A kept draft comes back over it. */
  opened: ReviewTexts
  /** The button's word: saving a review, or saving its answers again. */
  submitLabel: string
  /** Above the boxes: the computed facts he is answering about, and what he set himself the day before. */
  children?: ReactNode
  onSave: (answers: DayReviewAnswers) => Promise<void>
  onCancel: () => void
}

/**
 * **His three answers and his rating** (DAY-REVIEW-1, D-541) — one line each, at most 120 characters, in his own words
 * and whichever language he types (`dir="auto"`).
 *
 * - **Nothing is lost** (UX rule 4): the text is kept in this browser as he types and comes back after a reload; a
 *   save that fails leaves it on screen with the reason. The draft is forgotten only once the save has succeeded.
 * - **Nothing is written until he saves**: this form holds no row. «بستن» closes it and keeps the draft.
 * - `Ctrl+Enter` saves, as on a card.
 */
export function ReviewForm({ accountId, day, opened, submitLabel, children, onSave, onCancel }: ReviewFormProps) {
  const words = useWords(DAY_REVIEW_WORDS)
  const common = useWords(COMMON_WORDS)
  const key = draftKey(accountId, day)
  const [texts, setTexts] = useState<ReviewTexts>(() => readDraft(storage, key) ?? opened)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const answers = answersOf(texts)

  const type = (field: keyof ReviewTexts, text: string): void => {
    const next = { ...texts, [field]: text }
    setTexts(next)
    writeDraft(storage, key, next, opened)
  }
  const save = async (): Promise<void> => {
    if (answers === null || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSave(answers)
      forgetDraft(storage, key)
    } catch (cause: unknown) {
      setError(cause instanceof Error && cause.message !== '' ? `${words.failed} ${cause.message}` : words.failed)
      setBusy(false)
    }
  }
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      void save()
    }
  }

  return (
    <fieldset className={styles.form} data-review-form onKeyDown={onKeyDown}>
      <legend>{words.form.legend}</legend>
      {children}
      {(['best', 'mistake', 'tomorrow'] as const).map((field, index) => {
        const left = charactersLeft(texts[field])
        return (
          <Field key={field} label={words.form[field]}>
            {({ id, describedBy }) => (
              <>
                <TextInput id={id} aria-describedby={describedBy} invalid={left < 0} value={texts[field]} autoFocus={index === 0} onChange={(event) => { type(field, event.target.value) }} />
                <span className={`${styles.left} ${left < 0 ? styles.over : ''}`}>{words.form.left(left)}</span>
              </>
            )}
          </Field>
        )
      })}
      <Field label={words.form.discipline}>
        {({ id }) => (
          <Select id={id} value={texts.discipline} onChange={(event) => { type('discipline', event.target.value) }}>
            <option value="">{words.form.noRating}</option>
            {RATINGS.map((rating) => <option key={rating} value={rating}>{rating}</option>)}
          </Select>
        )}
      </Field>
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.buttons}>
        <Button variant="primary" disabled={answers === null || busy} onClick={() => { void save() }}>{submitLabel}</Button>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>{common.close}</Button>
      </div>
    </fieldset>
  )
}
