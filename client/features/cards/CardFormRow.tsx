import { useState } from 'react'

import { kindFilledFrom } from '../../../shared/card-kinds/index.ts'
import type { CardKindDefinition } from '../../../shared/card-kinds/types.ts'
import { useCardFormSupply } from './CardFormSupply.ts'
import { draftKey, draftSlot } from './draft.ts'
import { rowOf } from './kinds/index.ts'
import type { AttachImages, CardWriteInput } from './kinds/types.ts'
import type { CardRowProps } from './rowForm.ts'
import { forgetDraft } from './useCardDraft.ts'
import { useCardWrite } from './useCardWrite.ts'

/** The rows' own draft slot. Nothing is typed in a row, so what the slot holds is never his: it is emptied before a row reads it. */
const ROW_SLOT = 'row'

/**
 * **A new card on one row** (SCAN-2, D-1271) — the kind a terminal's order fills, asked of the registry (`Row`) as the calculator's
 * plan is; its state, its checks and its save are its form's. Gone once saved. A save whose answer was lost reads the day again:
 * the card may be there.
 */
export function CardFormRow(props: CardRowProps) {
  const definition = kindFilledFrom('ORDER', 'opening')
  return definition === null ? null : <Row {...props} definition={definition} />
}

function Row({ seed, day, slots, definition }: CardRowProps & { readonly definition: CardKindDefinition }) {
  const supply = useCardFormSupply()
  const [saved, setSaved] = useState(false)
  const [key] = useState(() => {
    const slot = draftKey(supply.accountId, day, draftSlot(undefined, definition.id, ROW_SLOT))
    forgetDraft(slot)
    return slot
  })
  const nothing = (): void => undefined
  const { handleSubmit } = useCardWrite({
    accountId: supply.accountId, card: undefined, kindId: definition.id, source: undefined, onCancel: nothing,
    onSaved: () => { setSaved(true); supply.afterWrite() },
  })
  const KindRow = rowOf(definition.id)
  if (KindRow === null || saved) return null
  return (
    <KindRow
      card={undefined} seed={seed} day={day} definition={definition} slots={slots}
      instruments={supply.instruments} balanceMinor={supply.balanceMinor} currency={supply.currency} thresholds={supply.thresholds} exposure={supply.exposure}
      draftKey={key}
      onSubmit={async (input: CardWriteInput, attachImages: AttachImages) => {
        try {
          await handleSubmit(input, attachImages)
        } catch (cause: unknown) {
          supply.afterWrite()
          throw cause
        }
      }}
      onCancel={nothing}
    />
  )
}
