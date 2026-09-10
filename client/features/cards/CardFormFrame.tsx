import { useState, type FormEvent, type ReactNode } from 'react'

import type { CardKindDefinition } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { nowIsoWithOffset } from '../../../shared/time.ts'
import { Button, Field, TextInput } from '../../design/index.ts'
import type { CardPayload, CardWriteInput } from './kinds/types.ts'
import { clockTime, composeOccurredAt } from './time.ts'
import styles from './CardFormFrame.module.css'

/**
 * The half of a card form that has nothing to do with its kind: when it happened, the actions,
 * and what the server said if it refused.
 *
 * Each kind's `Form` renders this and puts its own fields inside — exactly as each kind's `View`
 * renders its own `CardShell` (D-040). The frame is handed a `buildPayload` callback rather than
 * a description of the kind's fields, so there is no central place that knows what a kind is
 * made of, and a fifth kind needs no edit here (D-047).
 *
 * Two things it is careful about:
 *
 * 1. **The instant keeps its offset.** A date field and a time field, reassembled by
 *    `composeOccurredAt` — never a `datetime-local`, whose value has no offset at all (D-044).
 * 2. **A failed save keeps the text on screen** (UX rule 4). The error is displayed and nothing
 *    is cleared, so a 400 costs a correction rather than the whole entry.
 */
interface CardFormFrameProps {
  /** The card being edited, or undefined when creating. */
  card: Card | undefined
  /** The journal day the form opens on. Editable: moving a card re-files it (SPEC.md §5). */
  day: string
  /** Read for its label, so the submit button names the thing being written. Nothing branches. */
  definition: CardKindDefinition
  /**
   * An error about the payload as a whole rather than one field — a kind's Form sending a column
   * its schema does not declare. It has no field to sit beside, and it must not be silent.
   */
  formError?: string
  /**
   * The kind's own columns, built and validated by the kind's own Form.
   *
   * Returns `null` when the form has surfaced its own field errors and must not be submitted —
   * the message belongs beside the field it is about, which only the Form knows.
   */
  buildPayload: () => CardPayload | null
  onSubmit: (input: CardWriteInput) => Promise<void>
  onCancel: () => void
  /** The kind's own fields. */
  children: ReactNode
}

export function CardFormFrame({
  card,
  day: initialDay,
  definition,
  formError,
  buildPayload,
  onSubmit,
  onCancel,
  children,
}: CardFormFrameProps) {
  const [day, setDay] = useState(card?.day ?? initialDay)
  // The time auto-fills from the system clock on a new card (UX rule 3), and shows the digits an
  // existing card was written with — read off the string, never through `Date` (D-041).
  const [time, setTime] = useState(() => clockTime(card?.occurred_at ?? nowIsoWithOffset()))

  const [timeError, setTimeError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setSubmitError(null)
    setTimeError(null)

    const payload = buildPayload()
    if (payload === null) return

    let occurredAt: string
    try {
      occurredAt = composeOccurredAt(day, time, card?.occurred_at)
    } catch (cause: unknown) {
      setTimeError(cause instanceof Error ? cause.message : 'Enter a time as HH:MM.')
      return
    }

    setSaving(true)
    try {
      await onSubmit({ ...payload, day, occurred_at: occurredAt })
    } catch (cause: unknown) {
      // Nothing is cleared. Whatever was typed is still typed — including the message the server
      // itself gave, which names the field it refused (D-025).
      setSubmitError(cause instanceof Error ? cause.message : 'Could not save the card.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
      {children}

      <div className={styles.when}>
        {/* The two are deliberately different questions — see `composeOccurredAt`. The hint says
            so, because "day" and "time" otherwise read as one datetime split in half. */}
        <Field label="Day" hint="Which tab it is filed under. Moving it does not change when it happened.">
          {({ id, describedBy }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              type="date"
              value={day}
              required
              onChange={(event) => { setDay(event.target.value) }}
            />
          )}
        </Field>

        <Field label="Time" {...(timeError !== null ? { error: timeError } : {})}>
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              type="time"
              value={time}
              required
              onChange={(event) => { setTime(event.target.value) }}
            />
          )}
        </Field>
      </div>

      {formError !== undefined && (
        <p className={styles.error} role="alert">
          {formError}
        </p>
      )}

      {submitError !== null && (
        <p className={styles.error} role="alert">
          {submitError}
        </p>
      )}

      <div className={styles.actions}>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={saving}>
          {saving ? 'Saving…' : card === undefined ? `Add ${definition.label}` : 'Save changes'}
        </Button>
      </div>
    </form>
  )
}
