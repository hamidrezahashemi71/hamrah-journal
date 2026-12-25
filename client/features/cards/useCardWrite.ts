import { useState } from 'react'

import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useToast } from '../../design/index.ts'
import { ATTACH_WORDS } from '../attach/index.ts'
import { createCard, updateCard } from './api.ts'
import { retryInputOf } from './createOnly.ts'
import type { AttachImages, CardWriteInput } from './kinds/types.ts'

/**
 * **A card form's two ends: its save and its close** — moved out of `CardFormDialog` as they were (PLAN-2, D-767), so
 * the send dialog's embedded plan form saves and closes by the very same rules.
 */
export function useCardWrite({ accountId, card, kindId, source, under, onSaved, onCancel }: {
  accountId: string
  card: Card | undefined
  kindId: CardKindId
  /** The card a new one is recorded from — "Record the trade" (`record.ts`). */
  source: Card | undefined
  /** The card a new one is made under (UX-12 item 7): attached in the create itself, all or nothing. */
  under?: Card | undefined
  /** With the card written — its id for the page, the row for a caller that keeps showing it (the send dialog). */
  onSaved: (cardId: string, saved?: Card) => void
  onCancel: () => void
}): { handleSubmit: (input: CardWriteInput, attachImages: AttachImages) => Promise<void>; handleClose: () => void } {
  /**
   * The id of a card this form has already written, on a **create** whose images then failed.
   *
   * A save is a card row plus N uploads across N+1 requests, and nothing spans them. The dialog
   * deliberately stays open when the images fail, so that nothing typed or pasted is lost (UX
   * rule 4) — which means the very next thing that happens is Save being pressed again. Without
   * remembering this, that second press takes the `card === undefined` branch a second time and
   * writes a **second card**, leaving the first as a phantom row in the day with whatever images
   * had already attached to it.
   *
   * `data-integrity-reviewer` found it. It is the write-side form of SPEC.md §5's "any orphan row
   * is a bug", and it was reachable only through the retry that the keep-it-on-screen behaviour
   * exists to enable — so the feature and the defect arrived together.
   */
  const [written, setWritten] = useState<string | null>(null)
  const say = useToast()
  const attachWords = useWords(ATTACH_WORDS)

  /**
   * A save is two writes, and the order is forced: the card row, then its screenshots, because
   * an upload needs a card id and a new card has none until it exists.
   *
   * `onSaved` — which closes the dialog — fires only after **both**. That is the whole reason
   * `attachImages` is a callback the frame hands over rather than something it runs itself: if
   * the images fail, this function throws before closing anything, and the frame still has the
   * strip on screen to show alongside the message.
   *
   * A rejection is deliberately NOT caught here. The frame catches it, shows the server's own
   * message and keeps everything typed and pasted (UX rule 4, D-025) — swallowing it here would
   * close the dialog on a failed save and lose the entry.
   */
  async function handleSubmit(input: CardWriteInput, attachImages: AttachImages): Promise<void> {
    // The row this save is writing to: the card being edited, or — on a retry after the images
    // failed — the one the previous attempt already created. See `written` above.
    const existingId = card?.id ?? written

    /**
     * **The link is written here, on create, and only here.** The form never sees it: it is not a
     * field he edits, and `from_plan_card_id` is write-once (D-104), so the retry below — an update —
     * correctly does not send it. Whether the source may be linked to is the repository's to refuse
     * (D-105), and its sentence comes back through the frame like any other refusal.
     */
    const link = source === undefined ? {} : { from_plan_card_id: source.id }
    const place = under === undefined ? {} : { under_card_id: under.id }
    const creates = existingId === null || existingId === undefined

    const { card: saved, revision } = creates
      ? await createCard({ ...input, ...link, ...place, account_id: accountId, kind: kindId })
      // A retry is an update of the card this form's own create wrote: what that create stored once is not sent again.
      : await updateCard(existingId, card === undefined ? retryInputOf(input) : input)
    // Where it went, as a drag's own drop says it (S4); the drawing under its parent says the rest.
    if (creates && under !== undefined) say({ key: 'card-attach', tone: 'success', text: attachWords.attached })

    setWritten(saved.id)

    // The save's revision travels with its images, so the whole save is one line of the history (FIELD-1E, D-604).
    await attachImages(saved.id, revision)
    onSaved(saved.id, saved)
  }

  /**
   * Closing after a create whose images failed is **not** a cancel — the card exists.
   *
   * Deleting it here would be the other way to avoid a surprise row, and it is worse: it throws
   * away the text he typed, silently, in a dialog he is closing because the *screenshots* would
   * not attach. So the row stays and the day is refreshed, which is what `onSaved` does. The card
   * appears now, with whatever images did land, where otherwise it would turn up unannounced on
   * his next visit to that day.
   */
  function handleClose(): void {
    if (written === null) {
      onCancel()
      return
    }
    onSaved(written)
  }

  return { handleSubmit, handleClose }
}
