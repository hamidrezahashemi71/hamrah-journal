import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { Dialog } from '../../design/index.ts'
import { createCard, updateCard } from './api.ts'
import { getCardKindUi } from './kinds/index.ts'
import type { CardWriteInput } from './kinds/types.ts'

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
export type CardFormTarget = { mode: 'create'; kind: CardKindId } | { mode: 'edit'; card: Card }

interface CardFormDialogProps {
  target: CardFormTarget
  accountId: string
  /** The day tab being written in — where a new card is filed unless the form says otherwise. */
  day: string
  onSaved: () => void
  onCancel: () => void
}

export function CardFormDialog({ target, accountId, day, onSaved, onCancel }: CardFormDialogProps) {
  // An existing card already knows its kind; a new one is told. Note the discriminant is `mode`,
  // not `kind` — in this codebase `kind` means *card kind*, and the lint rule that guards the
  // registry rightly objects to the word being borrowed for anything else.
  const card = target.mode === 'edit' ? target.card : undefined
  const kindId = target.mode === 'edit' ? target.card.kind : target.kind

  const definition = getCardKind(kindId)
  const { Form } = getCardKindUi(kindId)

  async function handleSubmit(input: CardWriteInput): Promise<void> {
    // A rejection is deliberately NOT caught here. The frame catches it, shows the server's own
    // message and keeps everything typed (UX rule 4, D-025) — swallowing it here would close the
    // dialog on a failed save and lose the entry.
    if (card === undefined) {
      await createCard({ ...input, account_id: accountId, kind: kindId })
    } else {
      await updateCard(card.id, input)
    }
    onSaved()
  }

  return (
    <Dialog
      open
      title={`${card === undefined ? 'New' : 'Edit'} ${definition.label.toLowerCase()}`}
      onClose={onCancel}
    >
      <Form
        card={card}
        day={day}
        definition={definition}
        onSubmit={handleSubmit}
        onCancel={onCancel}
      />
    </Dialog>
  )
}
