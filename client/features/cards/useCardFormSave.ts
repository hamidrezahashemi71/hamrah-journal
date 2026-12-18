import { useRef, useState, type FormEvent } from 'react'

import type { CardKindDefinition } from '../../../shared/card-kinds/types.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { useToast } from '../../design/index.ts'
import type { DraftContent } from './draft.ts'
import { commitImages } from './images/api.ts'
import type { ImageNotice } from './images/clipboard.ts'
import { useStagedImages } from './images/useStagedImages.ts'
import type { AttachImages, CardPayload, CardWriteInput } from './kinds/types.ts'
import { CARDS_WORDS } from './locale/index.ts'
import { usePausedBirth } from './pausedBirth.ts'
import { normaliseTimeInput } from './time.ts'
import { useCardDraft } from './useCardDraft.ts'
import { useWhenFields, whenBaseline } from './useWhenFields.ts'

/**
 * **What a card form does with its draft and its save, whatever it looks like** (FAST-PLAN-1, D-1210) — moved out of
 * `CardFormFrame.tsx` whole, so a kind's second layout (the fast plan's slides) saves the way its form does: the same draft,
 * the same one save at a time, the same refusals. It holds no markup and knows no kind.
 */
export interface CardFormSaveProps {
  /** The card being edited, or undefined when creating. */
  card: Card | undefined
  /** The journal day the form opens on. Editable: moving a card re-files it (SPEC.md §5). */
  day: string
  /** Read for its label and `hasImages`, never branched on. */
  definition: CardKindDefinition
  /** The images the card already has. Empty when creating. */
  images?: readonly CardImage[]
  /**
   * The kind's own columns, built and validated by the kind's own Form.
   *
   * Returns `null` when the form has surfaced its own field errors and must not be submitted —
   * the message belongs beside the field it is about, which only the Form knows.
   */
  buildPayload: () => CardPayload | null
  onSubmit: (input: CardWriteInput, attachImages: AttachImages) => Promise<void | 'kept'> // 'kept': the #note editor's Ctrl+S left it open on a saved card — its draft goes on (NOTE-1A)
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
}

/** Hoisted so the default is not a new array on every render (`rerender-memo-with-default-value`). */
export const NO_IMAGES: readonly CardImage[] = []

export function useCardFormSave({
  card,
  day: initialDay,
  definition,
  images = NO_IMAGES,
  buildPayload,
  onSubmit,
  draftKey,
  draftValues,
  baselineValues,
  onRestoreDraft, updatedAt,
}: CardFormSaveProps) {
  const words = useWords(CARDS_WORDS)
  const errorText = useErrorText()
  const say = useToast()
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
  const birth = usePausedBirth(card, definition) // a new #plan while the day is paused: refused here, said in the action row (D-1124)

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
    if (inFlight.current || birth.shut) return // a shut birth writes nothing; the text stays (the draft is kept as typed)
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
      if (birth.held(cause)) return // 409 PAUSED: said in the action row, in his words — never a toast of English
      say({ key: 'card-save', tone: 'error', text: errorText(cause, words.form.saveError) })
      return
    } finally {
      inFlight.current = false
      media.release()
      setSaving(false)
    }
  }

  return { when, timeError, saving, imageNotice, setImageNotice, media, birth, draft, addFiles, submit: handleSubmit }
}
