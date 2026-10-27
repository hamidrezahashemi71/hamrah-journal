import { useRef } from 'react'

import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Dialog } from '../../design/index.ts'
import { CardFormBody } from './CardFormBody.tsx'
import { useCardFormSupply } from './CardFormSupply.ts'
import { getCardKindUi } from './kinds/index.ts'
import type { CardSeed } from './kinds/types.ts'
import { CARDS_WORDS } from './locale/index.ts'
import type { RecordTarget } from './record.ts'
import { useCardWrite } from './useCardWrite.ts'

/**
 * Writing a card, in a modal — `CardFormBody` inside a `Dialog` (PLAN-2, D-767: the body is shared with the send
 * dialog's «اصلاح»). What the form is handed besides its card comes from `CardFormSupply`, provided by the page.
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
  /**
   * A new card that opens with values handed to it — a plan made from the calculator (PLAN-1). `slot` is where its
   * draft lives: never the bare new-card slot, whose stale draft would overwrite the seed (`draft.ts`).
   */
  | { mode: 'seeded'; kind: CardKindId; seed: CardSeed; slot: string }

interface CardFormDialogProps {
  target: CardFormTarget
  /** The day tab being written in — where a new card is filed unless the form says otherwise. */
  day: string
  /** With the id of the card written — the page may want to know which (a plan made from the calculator). */
  onSaved: (cardId: string) => void
  onCancel: () => void
}

export function CardFormDialog({ target, day, onSaved, onCancel }: CardFormDialogProps) {
  const { accountId } = useCardFormSupply()
  const card = target.mode === 'edit' ? target.card : undefined
  const kindId = target.mode === 'edit' ? target.card.kind : target.kind
  const source = target.mode === 'record' ? target.from : undefined
  const kindLabel = useWords(getCardKindUi(kindId).words).label
  const words = useWords(CARDS_WORDS).kinds
  const title =
    card !== undefined
      ? words.editTitle(kindLabel)
      : source !== undefined
        ? words.recordTitle(kindLabel)
        : words.newTitle(kindLabel)
  const { handleSubmit, handleClose } = useCardWrite({ accountId, card, kindId, source, onSaved: (cardId) => { onSaved(cardId) }, onCancel })

  /** Whether the form still holds only what it opened with — reported by its draft (`formUntouched.ts`). */
  const untouched = useRef(true)
  /**
   * **`Esc` and × ask first once he has changed anything** (owner's ruling, 2026-10-18, D-574 — superseding D-538's
   * "does nothing"). Changed means against what the form opened with — a card being edited, a trade recorded from a
   * plan, a plan from the calculator all open with values that are not his edits. The time a new card opens with is
   * the clock's and does not count. «بستن» is Cancel: the draft is kept (UX rule 4).
   */
  const dirty = (): boolean => !untouched.current

  return (
    <Dialog
      open
      title={title}
      // This dialog holds work: a click beside it never closes it (D-574), and the draft cannot rescue the
      // screenshots pasted into it, only the words.
      dirty={dirty}
      onClose={handleClose}
    >
      <CardFormBody target={target} day={day} untouched={untouched} onSubmit={handleSubmit} onClose={handleClose} />
    </Dialog>
  )
}

