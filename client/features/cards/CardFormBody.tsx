import { useState, type RefObject } from 'react'

import { getCardKind } from '../../../shared/card-kinds/index.ts'
import { listInstant } from '../../../shared/feed-move/order.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { CardFormTarget } from './CardFormDialog.tsx'
import { ParentInstantContext } from './childOpening.ts'
import { useCardFormSupply } from './CardFormSupply.ts'
import { useDayCards } from './dayCards.ts'
import { draftKey, draftSlot, FAST_SLOT } from './draft.ts'
import { FormUntouchedContext } from './formUntouched.ts'
import { KindLabelContext } from './kindLabel.ts'
import { formOf, getCardKindUi, slidesOf } from './kinds/index.ts'
import type { AttachImages, CardWriteInput, FieldFocus } from './kinds/types.ts'
import { seedFrom } from './record.ts'

/**
 * **A card's form, wherever it is shown** — the card dialog's whole content, and the send dialog's «اصلاح» (PLAN-2
 * item 2, D-767): the same form, the same draft slot, the same save. It holds no dialog of its own.
 *
 * This is the second "which kind?" question, and the registry answers it in one line:
 * `getCardKindUi(kind).Form`. There is no list of forms here, and nothing to add when a fifth
 * kind arrives — which is the acceptance criterion in SPEC.md §9, applied to the hardest part of
 * the app to keep honest.
 */
export function CardFormBody({ target, day, untouched, focus, onSubmit, onClose }: {
  target: CardFormTarget
  /** The day tab being written in — where a new card is filed unless the form says otherwise. */
  day: string
  /** Whether the form still holds only what it opened with — reported by its draft (`formUntouched.ts`). */
  untouched: RefObject<boolean>
  /** The one box the form opens on, in place of its first (PLAN-2 item 2) — absent: the form's own first box. */
  focus?: FieldFocus | undefined
  onSubmit: (input: CardWriteInput, attachImages: AttachImages) => Promise<void>
  onClose: () => void
}) {
  const supply = useCardFormSupply()
  const dayCards = useDayCards()
  // An existing card already knows its kind; a new one is told. Note the discriminant is `mode`,
  // not `kind` — in this codebase `kind` means *card kind*, and the lint rule that guards the
  // registry rightly objects to the word being borrowed for anything else.
  const card = target.mode === 'edit' ? target.card : undefined
  const kindId = target.mode === 'edit' ? target.card.kind : target.kind
  const source = target.mode === 'record' ? target.from : undefined
  const parent = target.mode === 'under' ? target.parent : undefined
  const definition = getCardKind(kindId)
  const Form = (target.mode === 'fast' ? slidesOf(kindId) : null) ?? formOf(kindId)
  const kindLabel = useWords(getCardKindUi(kindId).words).label

  /**
   * The plan's numbers, captured once: the form reads them only when it opens, and the plan itself is never
   * written to by anything in this form.
   */
  const [seed] = useState(() => (target.mode === 'seeded' || target.mode === 'fast' ? target.seed : source !== undefined ? seedFrom(source, definition) : undefined))

  return (
    // The frame's "Add Plan" needs the label in the page's language; see `kindLabel.ts`.
    <FormUntouchedContext value={untouched}>
    <KindLabelContext value={kindLabel}><ParentInstantContext value={parent === undefined ? null : listInstant(parent, dayCards)}>
      <Form
        card={card}
        day={day}
        definition={definition}
        // The images the card being edited already has; a new card has none.
        images={card === undefined ? [] : supply.imagesOf(card.id)}
        {...(seed !== undefined ? { seed } : {})}
        {...(focus !== undefined ? { focus } : {})}
        instruments={supply.instruments}
        balanceMinor={supply.balanceMinor}
        currency={supply.currency}
        thresholds={supply.thresholds}
        exposure={supply.exposure}
        /*
         * Where this form's draft lives. On a create the key carries the *kind*, or an abandoned Analysis would be
         * restored into the next new Note — dropping its text into a form with different fields. On an edit it
         * carries the card id — so the send dialog's «اصلاح» and the card's own edit share one draft. `day` is the tab
         * the form opened on, never the editable field: the key has to be stable for the life of the form.
         */
        draftKey={draftKey(supply.accountId, day, draftSlot(card?.id, kindId, source?.id ?? (parent !== undefined ? `under:${parent.id}` : target.mode === 'seeded' ? target.slot : target.mode === 'fast' ? FAST_SLOT : undefined)))}
        onSubmit={onSubmit}
        onCancel={onClose}
      />
    </ParentInstantContext></KindLabelContext>
    </FormUntouchedContext>
  )
}
