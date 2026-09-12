import { useState, type FormEvent, type ReactNode } from 'react'

import type { CardKindDefinition } from '../../../shared/card-kinds/types.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { nowIsoWithOffset } from '../../../shared/time.ts'
import { Button, Field, TextInput } from '../../design/index.ts'
import { commitImages } from './images/api.ts'
import { imageFilesFrom } from './images/clipboard.ts'
import { ImageDropZone } from './images/ImageDropZone.tsx'
import { ImageStrip } from './images/ImageStrip.tsx'
import { useStagedImages } from './images/useStagedImages.ts'
import type { AttachImages, CardPayload, CardWriteInput } from './kinds/types.ts'
import { clockTime, composeOccurredAt, instantDateOf } from './time.ts'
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
 * Three things it is careful about:
 *
 * 1. **The instant keeps its offset.** A date field and a time field, reassembled by
 *    `composeOccurredAt` — never a `datetime-local`, whose value has no offset at all (D-044).
 * 2. **A failed save keeps the text on screen** (UX rule 4). The error is displayed and nothing
 *    is cleared, so a 400 costs a correction rather than the whole entry — and that now covers
 *    the pasted screenshots too, which are the expensive thing to lose.
 * 3. **Images are gated on `definition.hasImages`, here and nowhere else on the write side**
 *    (D-051). This is the one place a form learns a card can hold pictures; no kind's `Form`
 *    knows, and a fifth kind declares one boolean.
 */
interface CardFormFrameProps {
  /** The card being edited, or undefined when creating. */
  card: Card | undefined
  /** The journal day the form opens on. Editable: moving a card re-files it (SPEC.md §5). */
  day: string
  /** Read for its label and `hasImages`, never branched on. */
  definition: CardKindDefinition
  /** The images the card already has. Empty when creating. */
  images?: readonly CardImage[]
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
  onSubmit: (input: CardWriteInput, attachImages: AttachImages) => Promise<void>
  onCancel: () => void
  /** The kind's own fields. */
  children: ReactNode
}

/** Hoisted so the default is not a new array on every render (`rerender-memo-with-default-value`). */
const NO_IMAGES: readonly CardImage[] = []

export function CardFormFrame({
  card,
  day: initialDay,
  definition,
  images = NO_IMAGES,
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
  // The date of the instant itself, which is a different question from `day` (D-049).
  const [instantDate, setInstantDate] = useState(() =>
    card === undefined ? initialDay : instantDateOf(card.occurred_at, card.day),
  )

  /**
   * On a NEW card the tab is when it happened — there is no recorded instant yet to preserve, and
   * the "Happened on" field is not shown because there is nothing to correct.
   *
   * This is the one place a journal day writes to an instant's date, it is guarded, and it exists
   * only for cards that do not have one yet. On an edit the two are independent and this must not
   * fire (D-049). Keeping the coupling here rather than in a ternary at the submit site means the
   * composition below is unconditional — there is no branch there for a later reader to "simplify"
   * into the defect this whole decision exists to prevent.
   */
  function handleDayChange(next: string): void {
    setDay(next)
    if (card === undefined) setInstantDate(next)
  }

  const [timeError, setTimeError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const media = useStagedImages(images)

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setSubmitError(null)
    setTimeError(null)

    const payload = buildPayload()
    if (payload === null) return

    let occurredAt: string
    try {
      // Unconditional: the instant's date is always `instantDate`. `day` cannot reach it from
      // here at all — see `handleDayChange` for the one guarded place it seeds a new card.
      occurredAt = composeOccurredAt(instantDate, time, card?.occurred_at)
    } catch (cause: unknown) {
      setTimeError(cause instanceof Error ? cause.message : 'Enter a time as HH:MM.')
      return
    }

    setSaving(true)
    try {
      /**
       * The images cannot be sent with the card: an upload needs a card id, and on a create
       * there is no id until the row exists. So the frame hands the caller a closure to run
       * *after* it has saved and *before* it closes the dialog. If this throws, the caller has
       * not closed anything, and the catch below still has the strip to show.
       */
      const attachImages: AttachImages = definition.hasImages
        ? (cardId) => commitImages(cardId, media.staged, images, media.markUploaded)
        : () => Promise.resolve()

      await onSubmit({ ...payload, day, occurred_at: occurredAt }, attachImages)
    } catch (cause: unknown) {
      // Nothing is cleared. Whatever was typed is still typed, and whatever was pasted is still
      // in the strip — including the message the server itself gave (D-025).
      setSubmitError(cause instanceof Error ? cause.message : 'Could not save the card.')
      return
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      className={styles.form}
      onSubmit={(event) => void handleSubmit(event)}
      /**
       * **The paste listener belongs on the form, not on the image box.**
       *
       * A paste arrives at whatever has the caret — the body textarea, almost always, because he
       * types the note and then pastes the chart. Events bubble *up*, so a listener on the image
       * box below the fields would never see it: the headline feature of the whole app would do
       * nothing, in the one flow it exists for. The form is the common ancestor.
       *
       * **And it must not hijack every paste.** `imageFilesFrom` returns nothing for a text
       * clipboard, and this returns immediately in that case having touched the event not at all,
       * so pasting a paragraph of Farsi into the body still pastes Farsi. `preventDefault` is
       * called only on the branch that actually took an image.
       */
      onPaste={
        definition.hasImages
          ? (event) => {
              const files = imageFilesFrom(event.clipboardData.items)
              if (files.length === 0) return

              event.preventDefault()
              media.add(files)
            }
          : undefined
      }
    >
      {children}

      {/* The one gate on the write side (D-051). It reads a registry field; it does not know
          which kinds set it, and it never will. */}
      {definition.hasImages ? (
        <ImageDropZone onFiles={media.add}>
          <ImageStrip
            staged={media.staged}
            adding={media.adding}
            onRemove={media.remove}
            onMove={media.move}
          />
        </ImageDropZone>
      ) : null}

      <div className={styles.when}>
        {/* Two dates that mean different things, so each says which it is. Without the hints
            "Day" and "Happened on" read as one datetime split in half, which is the misreading
            the whole D-045/D-049 defect class comes from. */}
        <Field label="Day" hint="Which tab it is filed under.">
          {({ id, describedBy }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              type="date"
              value={day}
              required
              onChange={(event) => { handleDayChange(event.target.value) }}
            />
          )}
        </Field>

        {/* Only when editing. A new card's instant is dated by the tab it is written in, which is
            right by construction — a third date box on the fast path would be a keystroke charged
            on every entry the journal exists to make quick (UX rule 9). */}
        {card !== undefined && (
          <Field label="Happened on" hint="When it actually happened. This is what orders it and moves the balance.">
            {({ id, describedBy }) => (
              <TextInput
                id={id}
                aria-describedby={describedBy}
                type="date"
                value={instantDate}
                required
                onChange={(event) => { setInstantDate(event.target.value) }}
              />
            )}
          </Field>
        )}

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
