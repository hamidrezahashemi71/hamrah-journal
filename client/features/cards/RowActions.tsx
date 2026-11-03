import { isCopyable } from '../../../shared/card-kinds/copy.ts'
import { offersPriceAlert } from '../../../shared/card-kinds/price-alert.ts'
import { offersReminder } from '../../../shared/card-kinds/reminder.ts'
import type { CardKindDefinition } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { DetachButton } from '../attach/AttachControls.tsx'
import { WithdrawButton } from '../plan-closure/WithdrawButton.tsx'
import { LinkPlanButton } from '../plan-link/PlanLink.tsx'
import { PriceAlertButton } from '../price-alerts/PriceAlertButton.tsx'
import { ReminderButton } from '../reminders/ReminderButton.tsx'
import { CardActions } from './CardActions.tsx'
import { CopyCardButton } from './copy/CopyCardButton.tsx'
import { MistakeProposals } from './kinds/trade/review/MistakeProposals.tsx'
import { RecordButton } from './RecordButton.tsx'

/**
 * **A card row's actions** — moved out of `CardList` whole (LIVE-1), which the nesting would have grown past its
 * ceiling. Built by the list and handed to every View, which places them (D-040); which ones a card has is the
 * registry's and the data's to say, never a kind named here.
 */
export function RowActions({ card, recordsAs, instruments, onRecord, onEdit, onDelete, onClosureChange }: {
  card: Card
  recordsAs: CardKindDefinition | null
  instruments: readonly Instrument[]
  onRecord: () => void
  onEdit: () => void
  onDelete: () => void
  onClosureChange: () => void
}) {
  return (
    <CardActions
      // «ثبت معامله» stays on the header whenever anything fits; the rest may go to «…» (D-762).
      {...(recordsAs !== null ? { primary: <RecordButton kind={recordsAs.id} onRecord={onRecord} /> } : {})}
      onEdit={onEdit}
      onDelete={onDelete}
    >
      {/* An open plan holding no order may be withdrawn; one holding an order is closed by MetaTrader (D-359). */}
      {recordsAs !== null && card.mt5_ticket === null && <WithdrawButton cardId={card.id} onChanged={onClosureChange} />}
      {/* A recorded trade one open plan of his fits: one click names it (5L-B-fix) — the actions stay on a folded card. */}
      <LinkPlanButton card={card} />
      {/* Words and screenshots can go into another day or account whole; the registry says which kinds (UX-4). */}
      {isCopyable(card.kind) && <CopyCardButton card={card} />}
      {/* «هشدار قیمت» from a card that names a level before the price gets there; the registry says which (5L-D). */}
      {offersPriceAlert(card.kind) && <PriceAlertButton card={card} instruments={instruments} onSet={onClosureChange} />}
      {/* «یادآور» on a card that can remind him later; the registry says which — a #note (FIELD-1C). */}
      {offersReminder(card.kind) && <ReminderButton card={card} />}
      {/* A mistake the guard already measured on this card's position: one click tags it, never anything else (session 6). */}
      <MistakeProposals card={card} />
      {/* Out from under the card above, with fifteen seconds to undo (LIVE-1 AMENDMENT A) — a card he drew there. */}
      <DetachButton card={card} />
    </CardActions>
  )
}
