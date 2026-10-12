import { useId } from 'react'

import { MISTAKES } from '../../../../../../shared/mistakes/index.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import { PLAN_ADHERENCES } from '../../../../../../shared/schemas/trade-review.ts'
import { checklistOf, pickableSetups } from '../../../../../../shared/setups/index.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { Field, Select } from '../../../../../design/index.ts'
import { useSettingsLists } from '../../../../settings/lists.ts'
import { useDayCards } from '../../../dayCards.ts'
import { REVIEW_WORDS } from './locale/index.ts'
import { setupShown, withAnswer, withMistake, type ReviewState } from './reviewState.ts'
import { itemLabel, setupName } from './setupName.ts'
import styles from './Review.module.css'

/**
 * **How the trade was taken: its setup, that setup's entry checklist, "did I follow my plan?", and his mistakes**
 * (session 6). Every one is his to answer and none is needed for a save — the blank choice of each select is "not
 * answered", which the card stores as nothing and no figure ever reads as "no".
 *
 * Plain selects and checkboxes, so the keyboard reaches every one in order. The checklist is drawn only for a setup
 * that has one. A leg whose own setup is blank says which setup it counts under — its pyramid's first leg's.
 *
 * The setups and their checklists are the Settings page's (SET-1): the select offers the ones he still trades, and
 * the one this card already names even if he has retired it since — opening an old card never drops its setup.
 */
export function ReviewFields({ card, pyramid, review, onChange }: {
  card: Pick<Card, 'id' | 'pyramid_id'> | undefined
  /** The pyramid chosen in this form — what a leg's setup is inherited through. */
  pyramid: string
  review: ReviewState
  onChange: (next: ReviewState) => void
}) {
  const words = useWords(REVIEW_WORDS)
  const ticks = useId()
  const inherited = setupShown(card, null, pyramid === '' ? null : pyramid, useDayCards())
  const { setups } = useSettingsLists()
  const items = checklistOf(setups, review.setup === '' ? null : review.setup)

  return (
    <>
      <Field
        label={words.setup.label}
        {...(review.setup === '' && inherited !== null ? { hint: `${setupName(inherited.id, words, setups)} — ${words.setup.inherited}` } : {})}
      >
        {({ id, describedBy, invalid }) => (
          <Select id={id} aria-describedby={describedBy} invalid={invalid} value={review.setup} data-review="setup" onChange={(event) => { onChange({ ...review, setup: event.target.value }) }}>
            <option value="">{words.setup.blank}</option>
            {pickableSetups(setups, review.setup === '' ? null : review.setup).map((setup) => <option key={setup.id} value={setup.id}>{setupName(setup.id, words, setups)}</option>)}
          </Select>
        )}
      </Field>

      {items.length > 0 && (
        <fieldset className={styles.group} data-review="checklist">
          <legend className={styles.legend}>{words.checklist.title}</legend>
          {items.map((item) => (
            <Field key={item} label={itemLabel(review.setup, item, setups)}>
              {({ id, describedBy, invalid }) => (
                <Select id={id} aria-describedby={describedBy} invalid={invalid} value={review.answers[item] ?? ''} data-review-item={item} onChange={(event) => { onChange(withAnswer(review, item, event.target.value)) }}>
                  <option value="">{words.answer.blank}</option>
                  <option value="YES">{words.answer.YES}</option>
                  <option value="NO">{words.answer.NO}</option>
                </Select>
              )}
            </Field>
          ))}
        </fieldset>
      )}

      <Field label={words.adherence.label}>
        {({ id, describedBy, invalid }) => (
          <Select id={id} aria-describedby={describedBy} invalid={invalid} value={review.adherence} data-review="adherence" onChange={(event) => { onChange({ ...review, adherence: event.target.value }) }}>
            <option value="">{words.answer.blank}</option>
            {PLAN_ADHERENCES.map((answer) => <option key={answer} value={answer}>{words.answer[answer]}</option>)}
          </Select>
        )}
      </Field>

      <fieldset className={styles.group} data-review="mistakes">
        <legend className={styles.legend}>{words.mistakes.label}</legend>
        <div className={styles.ticks}>
          {MISTAKES.map((mistake) => (
            // `label[for]`, like every `Field`: it is how `e2e/form-cases.ts` finds a control, so a tick is compared too.
            <span key={mistake.id} className={styles.tick}>
              <input id={`${ticks}-${mistake.id}`} type="checkbox" checked={review.mistakes.includes(mistake.id)} data-review-mistake={mistake.id} onChange={(event) => { onChange(withMistake(review, mistake.id, event.target.checked)) }} />
              <label htmlFor={`${ticks}-${mistake.id}`}>{words.mistake[mistake.id]}</label>
            </span>
          ))}
        </div>
      </fieldset>
    </>
  )
}
