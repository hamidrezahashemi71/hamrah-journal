import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

import type { CardKindDefinition } from '../../../shared/card-kinds/types.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { ActionRow, Button, useToast } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { CardWhenFields } from './CardWhenFields.tsx'
import { DraftNotice } from './DraftNotice.tsx'
import type { DraftContent } from './draft.ts'
import { commitImages } from './images/api.ts'
import { imageFilesFrom, type ImageNotice } from './images/clipboard.ts'
import { ImageDropZone } from './images/ImageDropZone.tsx'
import { ImageStrip } from './images/ImageStrip.tsx'
import { useStagedImages } from './images/useStagedImages.ts'
import { useKindLabel } from './kindLabel.ts'
import type { AttachImages, CardPayload, CardWriteInput } from './kinds/types.ts'
import { isSaveChord } from './keymap.ts'
import { CARDS_WORDS } from './locale/index.ts'
import { normaliseTimeInput } from './time.ts'
import { useCardDraft } from './useCardDraft.ts'
import { useWhenFields, whenBaseline } from './useWhenFields.ts'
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
  onSubmit: (input: CardWriteInput, attachImages: AttachImages) => Promise<void | 'kept'> // 'kept': the #note editor's Ctrl+S left it open on a saved card — its draft goes on (NOTE-1A)
  onCancel: () => void
  updatedAt?: string | null | undefined // the card's `updated_at` as the form last wrote it — the editor's autosave moves it (NOTE-1A); else the card's
  /**
   * The key this form's draft is stored under, from `draftKey`. The dialog builds it, because it
   * is the only thing that knows the account and whether this is a create or an edit.
   */
  draftKey: string
  /**
   * The kind's own field values, **raw — as typed, not as parsed**: `"125.5"`, never `12550`.
   *
   * This is how a draft captures a kind's own columns without anything central knowing what they
   * are. The frame owns `day`, `instantDate` and `time` because every card has them; each `Form`
   * owns and hands over its own, exactly as it already builds its own payload (D-046). A fifth
   * kind adds these lines inside its own folder, which §3's recipe already sends you to.
   */
  draftValues: Record<string, string>
  /** The same values as they are with no draft — so "nothing was typed" is distinguishable. */
  baselineValues: Record<string, string>
  /** Put a draft's values back. Only the kind's own `Form` knows which setter each one belongs to. */
  onRestoreDraft: (values: Record<string, string>) => void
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
  draftKey,
  draftValues,
  baselineValues,
  onRestoreDraft, updatedAt,
  children,
}: CardFormFrameProps) {
  const words = useWords(CARDS_WORDS)
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  const say = useToast()
  const kindLabel = useKindLabel()
  /**
   * **When this card happened, and which tab it is filed under** — `useWhenFields`, which owns both and
   * the two rules relating them. It also owns the instant a deal fill opens with (21C).
   */
  const when = useWhenFields(card, initialDay)

  const [timeError, setTimeError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  /**
   * **One save at a time, decided synchronously** (11d, D-135). `saving` disables the button, but a
   * disabled button does not stop `requestSubmit()` from the chord, and state is only seen after a render:
   * a second `Ctrl+Enter` — or a held key repeating — before the create answered wrote a second card and
   * uploaded the staged screenshots again. A ref is read the instant the second submit arrives.
   */
  const inFlight = useRef(false)
  /** Something pasted, dropped or picked was not an image. Cleared as soon as one arrives. */
  const [imageNotice, setImageNotice] = useState<ImageNotice | null>(null)

  const media = useStagedImages(images)

  /**
   * **A draft holds text and field values. It cannot hold screenshots** — they are `File` objects,
   * and at screenshot sizes they have no business in `localStorage` even encoded.
   *
   * So the count of *pending* ones goes in instead, and the notice admits what did not come back.
   * Not yet stored only: on an edit the already-stored images are re-fetched from the server with the
   * card and were never at risk, so counting them would raise an alarm about nothing.
   */
  const pendingImageCount = media.staged.filter((entry) => entry.state !== 'kept').length

  const content: DraftContent = { day: when.day, instantDate: when.instantDate, time: when.time, values: draftValues, pendingImageCount }
  const baseline: DraftContent = {
    ...whenBaseline(when, card, initialDay),
    values: baselineValues,
    pendingImageCount: 0,
  }

  const draft = useCardDraft({
    key: draftKey,
    cardUpdatedAt: updatedAt ?? card?.updated_at ?? null,
    content,
    baseline,
    onApply: (restored) => {
      // The draft recorded both, so both are put back as they were — the instant's date **after** the
      // day, because `changeDay`'s coupling would otherwise have the last word on a card without one.
      when.changeDay(restored.day)
      when.setInstantDate(restored.instantDate)
      when.restoreTime(restored.time)
      onRestoreDraft(restored.values)
    },
  })

  function addFiles(files: readonly File[]): void {
    setImageNotice(media.add(files) ? null : 'stillSaving')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (inFlight.current) return
    setTimeError(null)

    const payload = buildPayload()
    if (payload === null) return

    /**
     * The time field normalises on blur — but `Ctrl+Enter` saves from inside the body textarea (D-053),
     * so without this `1430` saved by the chord would be refused where a click saves it: correct by
     * accident of where the caret was. `setTime` too, so the field shows what was actually saved.
     */
    const normalisedTime = normaliseTimeInput(when.time)
    if (normalisedTime !== when.time) when.setTime(normalisedTime)

    let occurredAt: string
    try {
      // Unconditional: the instant's date is always the instant's own. `day` cannot reach it from here
      // at all — see `useWhenFields`' `changeDay` for the one guarded place it seeds a card without one.
      occurredAt = when.compose(normalisedTime)
    } catch {
      setTimeError(words.when.timeRefusal(normalisedTime))
      return
    }

    inFlight.current = true
    setSaving(true)
    try {
      const staged = await media.settled()
      /**
       * The images cannot be sent with the card: an upload needs a card id, which a create has only
       * once the row exists. So the caller gets a closure to run after saving and before closing; if it
       * throws, nothing has closed, and the catch below still has the strip to show.
       */
      const attachImages: AttachImages = definition.hasImages
        ? (cardId, revision) => commitImages(cardId, staged, images, media.markUploaded, revision)
        : () => Promise.resolve()

      const kept = await onSubmit({ ...payload, day: when.day, occurred_at: occurredAt }, attachImages)

      /**
       * Saved — nothing unsaved is left to keep. After `onSubmit`, deliberately: it resolves only once the
       * row *and* its screenshots are on the server (D-054), and a throw on either skips this line. Clearing
       * earlier would delete the draft on the exact path — a failed save — that drafts exist to protect.
       */
      if (kept === 'kept') draft.discard() // the editor's Ctrl+S stays open: its draft goes on from what is now saved (NOTE-1A)
      else draft.clear()
    } catch (cause: unknown) {
      // Nothing is cleared: what was typed and pasted stays, beside the server's own message (D-025).
      say({ key: 'card-save', tone: 'error', text: errorText(cause, words.form.saveError) })
      return
    } finally {
      inFlight.current = false
      media.release()
      setSaving(false)
    }
  }

  return (
    <form
      className={styles.form}
      // A kind that writes in the editor fills the dialog, and only its text scrolls (UX-9 item 3) — the registry's field.
      data-layout={definition.writing}
      onSubmit={(event) => void handleSubmit(event)}
      /**
       * **`Ctrl`/`Cmd`+`Enter` saves** (UX rule 2), and it is on the form for exactly D-053's
       * reason: the caret is in the body textarea, because he types the note and then saves, and
       * keydown bubbles *up*. A handler on the submit button would only fire when the button
       * already had focus — which is precisely when the chord is not needed.
       *
       * `requestSubmit()` rather than calling `handleSubmit` directly: it runs native constraint
       * validation first, so a `required` field that is empty is reported by the browser exactly
       * as it is when the button is clicked. Calling the handler would skip that and send an
       * invalid payload to the server to be refused there instead.
       *
       * Bare `Enter` deliberately does nothing — it is a newline in the body, and he writes
       * multi-line entries (see `isSaveChord`).
       */
      onKeyDown={(event) => {
        if (!isSaveChord(event)) return
        event.preventDefault()
        // A held chord repeats; one press is one save (D-135).
        if (event.repeat) return
        const form = event.currentTarget

        /**
         * **Leave the box first, exactly as a click on the Save button does** (11d).
         *
         * A click moves focus off the field, so every `onBlur` has run and committed before the save
         * reads the form. The chord never leaves the box. `data-integrity-reviewer` found what that cost:
         * money typed into Risk amount settles on leaving it (`settleMoneyRequest`), so `159.99` saved by
         * the chord stored 1.60% beside the 0.15 lot sized from the typed amount — a size that does not
         * hold the percentage recorded next to it — while a click saved 0.16.
         *
         * `flushSync` commits whatever the blur changed before `requestSubmit` reads it; React reads the
         * form's current handlers at dispatch, so the save sees the settled form. Focus goes back
         * afterwards, so a refused save leaves the caret where he left it.
         */
        const active = document.activeElement
        if (active instanceof HTMLElement && form.contains(active)) {
          flushSync(() => { active.blur() })
        }
        form.requestSubmit()
        if (active instanceof HTMLElement && active.isConnected) active.focus()
      }}
      /**
       * **The paste listener belongs on the form, not on the image box.**
       *
       * A paste arrives at whatever has the caret — the body textarea, almost always, because he
       * types the note and then pastes the chart. Events bubble *up*, so a listener on the image
       * box below the fields would never see it: the headline feature of the whole app would do
       * nothing, in the one flow it exists for. The form is the common ancestor.
       *
       * **And it must not hijack every paste.** `imageFilesFrom` returns nothing for a text
       * clipboard, so a clipboard carrying no file at all is left entirely alone and pasting a
       * paragraph of Farsi into the body still pastes Farsi. `preventDefault` is called only on
       * the branch that actually took an image.
       *
       * A clipboard that *does* carry a file which is not an image is a different case: there is
       * nothing to paste as text either, so it is refused out loud rather than silently. That was
       * the gap — pasting the wrong thing looked exactly like the app being broken.
       */
      onPaste={
        definition.hasImages
          ? (event) => {
              const files = imageFilesFrom(event.clipboardData.items)
              if (files.length > 0) {
                event.preventDefault()
                addFiles(files)
                return
              }

              if (event.clipboardData.files.length > 0) {
                event.preventDefault()
                setImageNotice('notAnImage')
              }
            }
          : undefined
      }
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
          <ImageStrip
            staged={media.staged}
            onRemove={media.remove}
            onMove={media.move}
          />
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
        clock={{ date: when.instantDate, previous: when.opening ?? undefined }}
      />

      {/* Always in reach while the form scrolls, its refusal with it (UX-11 item 23, D-1066); the #note's layout places it. */}
      <ActionRow ground="dialog" className={styles.actions} message={formError === undefined ? undefined : <p className={styles.error} role="alert">{formError}</p>}>
        <Button variant="secondary" onClick={onCancel}>{common.cancel}</Button>
        <Button variant="primary" type="submit" disabled={saving}>
          {saving ? words.form.saving : card === undefined ? words.kinds.add(kindLabel) : words.form.saveChanges}
        </Button>
      </ActionRow>
    </form>
  )
}
