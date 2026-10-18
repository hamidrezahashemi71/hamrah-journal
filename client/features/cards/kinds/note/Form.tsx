import { useState } from 'react'

import type { ReminderInput } from '../../../../../shared/schemas/reminder.ts'
import { useWords } from '../../../../app/locale/useWords.ts'
import { draftFromValues, draftOf, draftValuesOf, inputOf, sameDraft, type DraftProblem } from '../../../reminders/draft.ts'
import { askOnce, pageNotifications, permissionOf } from '../../../reminders/notifier.ts'
import { ReminderFields } from '../../../reminders/ReminderFields.tsx'
import { useReminders } from '../../../reminders/RemindersProvider.tsx'
import { AuthorField } from '../../author/AuthorField.tsx'
import { useAuthor } from '../../author/useAuthor.ts'
import { BodyField } from '../../CardFields.tsx'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { CARDS_WORDS } from '../../locale/index.ts'
import { FORM_LEVEL, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'

/**
 * Anything else worth keeping about the day. `body`, and — since UX-4 — who wrote it; and because the payload is
 * built from what the schema declares rather than from the row, a Note cannot accidentally send
 * a timeframe or a money column. The server would refuse it (D-020) and the DB after that; this
 * is simply the first of the three layers that agree.
 *
 * **«یادآور»** (FIELD-1C, plan dialog Q4): ticked, the reminder travels in the same request and is written with the card
 * in one transaction. Sent only when its fields changed — so editing a note's words never resets a reminder that has
 * rung — and untick it on a note that has one to end it. Its fields are in the draft, as the body is (UX rule 4).
 */
export function NoteForm({
  card,
  day,
  definition,
  images,
  draftKey,
  onSubmit,
  onCancel,
}: CardFormProps) {
  const [body, setBody] = useState(card?.body ?? '')
  const author = useAuthor(card)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const words = useWords(CARDS_WORDS).fields
  const reminders = useReminders()
  const existing = card === undefined ? null : reminders.ofCard(card.id)
  const [reminderBaseline] = useState(() => draftOf(existing, new Date()))
  const [reminder, setReminder] = useState(reminderBaseline)
  const [reminderProblem, setReminderProblem] = useState<DraftProblem | null>(null)
  const [permission, setPermission] = useState(() => permissionOf(pageNotifications()))

  /** The reminder as the save sends it: unchanged is absent, unticked on one that exists is its end, else the reminder. */
  function reminderPart(): { reminder?: ReminderInput | null } | null {
    if (sameDraft(reminder, reminderBaseline)) return {}
    if (!reminder.on) return existing === null ? {} : { reminder: null }
    const made = inputOf(reminder, new Date())
    if ('problem' in made) {
      setReminderProblem(made.problem)
      return null
    }
    return { reminder: made.input }
  }

  function buildPayload(): CardPayload | null {
    const payload = { body, ...author.columns }
    const found = fieldErrors(definition.schema, payload)
    setErrors(found)
    const part = reminderPart()
    return Object.keys(found).length === 0 && part !== null ? { ...payload, ...part } : null
  }

  return (
    <CardFormFrame
      card={card}
      day={day}
      definition={definition}
      {...(images !== undefined ? { images } : {})}
      {...(errors[FORM_LEVEL] !== undefined ? { formError: errors[FORM_LEVEL] } : {})}
      buildPayload={buildPayload}
      onSubmit={async (input, attachImages) => {
        // Asked once, on the first save that wants the browser to notify (FIELD-1C).
        if (input.reminder?.channels.browser === true) setPermission(await askOnce(pageNotifications()))
        await onSubmit(input, attachImages)
        reminders.reload()
      }}
      onCancel={onCancel}
      // The kind's own fields, for the draft: raw strings as typed, never the parsed payload. The
      // frame stores and restores them without learning what they are (see `draft.ts`).
      draftKey={draftKey}
      draftValues={{ body, ...author.draft, ...draftValuesOf(reminder) }}
      baselineValues={{ body: card?.body ?? '', ...author.baseline, ...draftValuesOf(reminderBaseline) }}
      onRestoreDraft={(values) => {
        setBody(values.body ?? '')
        author.restore(values)
        setReminder(draftFromValues(values, reminderBaseline))
      }}
    >
      <BodyField
        value={body}
        onChange={setBody}
        label={words.note}
        autoFocus
        {...(errors.body !== undefined ? { error: errors.body } : {})}
      />
      <AuthorField state={author} {...(errors.author_source_id !== undefined ? { error: errors.author_source_id } : {})} />
      <ReminderFields draft={reminder} onChange={(next) => { setReminder(next); setReminderProblem(null) }} problem={reminderProblem}
        permission={permission} toggle="shown" />
    </CardFormFrame>
  )
}
