import { useState } from 'react'

import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Thresholds } from '../../../shared/position-checks.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Dialog } from '../../design/index.ts'
import { createCard, updateCard } from './api.ts'
import { draftKey, draftSlot } from './draft.ts'
import { KindLabelContext } from './kindLabel.ts'
import { getCardKindUi } from './kinds/index.ts'
import type { AttachImages, CardWriteInput, Exposure } from './kinds/types.ts'
import { dealSeed, type DealFillTarget, type FillTarget } from '../fill/target.ts'
import { CARDS_WORDS } from './locale/index.ts'
import { seedFrom, type RecordTarget } from './record.ts'
import { SeededInstantContext } from './seededInstant.ts'

/**
 * Writing a card, in a modal.
 *
 * This is the second "which kind?" question, and the registry answers it in one line:
 * `getCardKindUi(kind).Form`. There is no list of forms here, and nothing to add when a fifth
 * kind arrives — which is the acceptance criterion in SPEC.md §9, applied to the hardest part of
 * the app to keep honest.
 *
 * The dialog owns the *request*; the Form owns the *columns*. That split is why the create and
 * edit paths can share one component without either of them knowing what a Result card is.
 *
 * `Dialog` wraps the native `<dialog>` (D-033), so `Esc`, focus trapping and an inert background
 * are already correct here and cost nothing.
 */
export type CardFormTarget =
  | { mode: 'create'; kind: CardKindId }
  | { mode: 'edit'; card: Card }
  /** A new card recorded from another — "Record the trade" (`record.ts`). */
  | RecordTarget
  /** A new card pre-filled from MetaTrader — the numbers are the terminal's, the saving is his (day 18). */
  | FillTarget
  /** A new `#trade` pre-filled from an executed deal — the costs and the broker's clock ride with it (21B). */
  | DealFillTarget

interface CardFormDialogProps {
  target: CardFormTarget
  accountId: string
  /** The day tab being written in — where a new card is filed unless the form says otherwise. */
  day: string
  /** The images the card being edited already has. Empty for a new card. */
  images?: readonly CardImage[]
  /** The instruments table and the account's figures — passed to the Form, never read here. */
  instruments: readonly Instrument[]
  balanceMinor: number | null
  currency: string
  thresholds: Thresholds
  exposure: Exposure
  onSaved: () => void
  onCancel: () => void
}

export function CardFormDialog({
  target,
  accountId,
  day,
  images,
  instruments,
  balanceMinor,
  currency,
  thresholds,
  exposure,
  onSaved,
  onCancel,
}: CardFormDialogProps) {
  // An existing card already knows its kind; a new one is told. Note the discriminant is `mode`,
  // not `kind` — in this codebase `kind` means *card kind*, and the lint rule that guards the
  // registry rightly objects to the word being borrowed for anything else.
  const card = target.mode === 'edit' ? target.card : undefined
  const kindId = target.mode === 'edit' ? target.card.kind : target.kind
  const source = target.mode === 'record' ? target.from : undefined
  const filled = target.mode === 'fill' ? target.fill : undefined
  // A deal fill is its own target because what rides beside the payload differs: no `plan_source`, but
  // what the broker charged, its own stamp, and the link to the plan this execution answers.
  const dealFill = target.mode === 'deal-fill' ? target : undefined

  const definition = getCardKind(kindId)
  const { Form, words: kindWords } = getCardKindUi(kindId)
  const kindLabel = useWords(kindWords).label
  const words = useWords(CARDS_WORDS).kinds
  const title =
    card !== undefined
      ? words.editTitle(kindLabel)
      : source !== undefined
        ? words.recordTitle(kindLabel)
        : words.newTitle(kindLabel)

  /**
   * The plan's numbers — or a deal's, with what the broker charged (23A) — captured once: the form reads
   * them only when it opens, and the plan itself is never written to by anything in this dialog.
   */
  const [seed] = useState(() =>
    source !== undefined ? seedFrom(source, definition) : (filled?.seed ?? dealSeed(dealFill)),
  )

  /**
   * The id of a card this dialog has already written, on a **create** whose images then failed.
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
    // failed — the one the previous attempt already created. See `written` below.
    const existingId = card?.id ?? written

    /**
     * **The link is written here, on create, and only here.** The form never sees it: it is not a
     * field he edits, and `from_plan_card_id` is write-once (D-104), so the retry below — an update —
     * correctly does not send it. Whether the source may be linked to is the repository's to refuse
     * (D-105), and its sentence comes back through the frame like any other refusal.
     */
    const link = source === undefined ? {} : { from_plan_card_id: source.id }

    /**
     * **The ticket and its source ride here, beside the link, and for the same reasons.** They are not
     * fields he edits, so the form never sees them; and `mt5_ticket` is write-once (`NEVER_UPDATED`),
     * so the retry path below — an update — correctly does not send it.
     *
     * Whether this ticket is already on a live card of this kind is the **database's** to refuse, through
     * the partial unique index 0008 added; the route turns that into a sentence. A check here would be a
     * property of this caller, which is the argument D-087 rejects.
     */
    const fromTerminal =
      filled === undefined ? {} : { mt5_ticket: filled.mt5_ticket, plan_source: filled.plan_source }

    /**
     * **What the broker said, beside the numbers he is saving** (21B). All three are write-once
     * (`NEVER_UPDATED`), so the retry path below — an update — correctly sends none of them.
     *
     * **`occurred_at` is deliberately NOT here** (21C): spread *after* `input`, it overwrote the instant
     * the form had composed, so a time he corrected in the box was discarded in silence. It now reaches
     * the form *before* it opens (`SeededInstantContext` below) — early enough to be seen and edited
     * rather than late enough to overrule him. `day` is untouched either way (§6's date banner).
     */
    const fromDeal =
      dealFill === undefined
        ? {}
        : {
            mt5_ticket: dealFill.fill.mt5_ticket,
            commission_minor: dealFill.fill.commission_minor,
            swap_minor: dealFill.fill.swap_minor,
            mt5_broker_time: dealFill.fill.broker_time,
            ...(dealFill.fromPlanCardId === null ? {} : { from_plan_card_id: dealFill.fromPlanCardId }),
          }

    const saved =
      existingId === null || existingId === undefined
        ? await createCard({ ...input, ...link, ...fromTerminal, ...fromDeal, account_id: accountId, kind: kindId })
        : await updateCard(existingId, input)

    setWritten(saved.id)

    await attachImages(saved.id)
    onSaved()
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
    onSaved()
  }

  return (
    <Dialog
      open
      title={title}
      // This dialog holds work. A click beside it must not discard the entry and the screenshots
      // pasted into it — and the draft cannot rescue the screenshots, only the words. `Esc` and
      // Cancel still close it, because those are decisions.
      dismiss="explicit"
      onClose={handleClose}
    >
      {/* The frame's "Add Plan" needs the label in the page's language; see `kindLabel.ts`. */}
      <KindLabelContext value={kindLabel}>
        {/* The instant the form opens with, when something already knows it: the deal's own, converted to
            his offset, and `null` on every other target. See `seededInstant.ts` (21C). */}
        <SeededInstantContext value={dealFill?.fill.occurred_at ?? null}>
          <Form
            card={card}
            day={day}
            definition={definition}
            {...(images !== undefined ? { images } : {})}
            {...(seed !== undefined ? { seed } : {})}
            instruments={instruments}
            balanceMinor={balanceMinor}
            currency={currency}
            thresholds={thresholds}
            exposure={exposure}
            /*
             * Where this form's draft lives. Built here because this is the only component that knows
             * the account and whether a card is being created or edited.
             *
             * On a create the key carries the *kind*, or an abandoned Analysis would be restored into
             * the next new Note — dropping its text into a form with different fields. On an edit it
             * carries the card id. `day` is the tab the dialog opened on, never the editable field:
             * the key has to be stable for the life of the form.
             */
            draftKey={draftKey(accountId, day, draftSlot(card?.id, kindId, source?.id ?? filled?.mt5_ticket ?? dealFill?.fill.mt5_ticket))}
            onSubmit={handleSubmit}
            onCancel={handleClose}
          />
        </SeededInstantContext>
      </KindLabelContext>
    </Dialog>
  )
}
