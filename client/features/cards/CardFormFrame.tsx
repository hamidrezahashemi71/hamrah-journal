import type { ReactNode } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { ActionRow, Button } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { CardWhenFields } from './CardWhenFields.tsx'
import { DraftNotice } from './DraftNotice.tsx'
import { pasteInto } from './images/clipboard.ts'
import { ImageDropZone } from './images/ImageDropZone.tsx'
import { ImageStrip } from './images/ImageStrip.tsx'
import { useKindLabel } from './kindLabel.ts'
import { CARDS_WORDS } from './locale/index.ts'
import { NO_IMAGES, useCardFormSave, type CardFormSaveProps } from './useCardFormSave.ts'
import { useSaveChord } from './useSaveChord.ts'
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
 * 2. **A failed save keeps the text on screen** (UX rule 4). The error is a toast (D-818) and nothing
 *    is cleared, so a 400 costs a correction rather than the whole entry — and that now covers
 *    the pasted screenshots too, which are the expensive thing to lose.
 * 3. **Images are gated on `definition.hasImages`, here and nowhere else on the write side**
 *    (D-051). This is the one place a form learns a card can hold pictures; no kind's `Form`
 *    knows, and a fifth kind declares one boolean.
 */
interface CardFormFrameProps extends CardFormSaveProps {
  /**
   * An error about the payload as a whole rather than one field — a kind's Form sending a column
   * its schema does not declare. It has no field to sit beside, and it must not be silent.
   */
  formError?: string
  onCancel: () => void
  /** The kind's own fields. */
  children: ReactNode
}

export function CardFormFrame({ formError, onCancel, children, ...save }: CardFormFrameProps) {
  const { card, definition, images = NO_IMAGES, draftValues } = save
  const words = useWords(CARDS_WORDS)
  const common = useWords(COMMON_WORDS)
  const kindLabel = useKindLabel()
  // When it happened, the draft, the staged pictures and the save itself — one hook, so another layout saves the same way.
  const { when, timeError, saving, imageNotice, setImageNotice, media, birth, draft, addFiles, submit } = useCardFormSave(save)
  const chord = useSaveChord()

  return (
    <form
      className={styles.form}
      // A kind that writes in the editor fills the dialog, and only its text scrolls (UX-9 item 3) — the registry's field.
      data-layout={definition.writing}
      onSubmit={(event) => { event.preventDefault(); void submit() }}
      // **`Ctrl`/`Cmd`+`Enter` saves** (UX rule 2) — on the form and, with the focus elsewhere in its dialog, on the
      // window (`useSaveChord`, UX-12 item 1, D-1091); either way the box is left first, as a click on Save leaves it (11d).
      ref={chord.form}
      onKeyDown={chord.onKeyDown}
      // The form's paste — Ctrl+V, the app's headline feature: why it is the form's and how it leaves text alone, in `pasteInto`.
      onPaste={definition.hasImages ? pasteInto(addFiles, setImageNotice) : undefined}
    >
      {/*
        What the form found unsaved, and — the part that matters — what could not come back with
        it. Above the fields, because it is about every one of them.
      */}
      <DraftNotice
        prompt={draft.prompt}
        onAccept={draft.accept}
        onDismiss={draft.dismissNotice}
        onDiscard={draft.discard}
      />

      {children}

      {/* The one gate on the write side (D-051). It reads a registry field; it does not know
          which kinds set it, and it never will. */}
      {definition.hasImages ? (
        <ImageDropZone
          onFiles={addFiles}
          onReject={setImageNotice}
          notice={imageNotice}
        >
          <ImageStrip staged={media.staged} saved={images} texts={draftValues} onRemove={media.remove} onMove={media.move} />
        </ImageDropZone>
      ) : null}

      <CardWhenFields
        day={when.day}
        onDayChange={when.changeDay}
        /*
          Shown whenever there **is** an instant: on an edit, and on a card filled from a deal, where
          the broker's own window can straddle midnight and the date is then the only thing on screen
          that could be wrong. A card with no instant yet still hides it — a third date box on the
          fast path would be a keystroke charged on every entry (UX rule 9).
        */
        instantDate={when.shownInstantDate}
        onInstantDateChange={when.setInstantDate}
        time={when.time}
        onTimeChange={when.setTime}
        timeError={timeError}
        clock={{ date: when.instantDate, previous: when.keep }}
      />

      {/* Always in reach while the form scrolls, its refusal with it (UX-11 item 23, D-1066); the #note's layout places it. */}
      <ActionRow ground="dialog" className={styles.actions} message={(birth.line ?? formError) === undefined ? undefined : <p className={styles.error} role="alert" data-form-refusal>{birth.line ?? formError}</p>}>
        <Button variant="secondary" onClick={onCancel}>{common.cancel}</Button>
        <Button variant="primary" type="submit" disabled={saving} aria-disabled={birth.shut || undefined}>
          {saving ? words.form.saving : card === undefined ? words.kinds.add(kindLabel) : words.form.saveChanges}
        </Button>
      </ActionRow>
    </form>
  )
}
