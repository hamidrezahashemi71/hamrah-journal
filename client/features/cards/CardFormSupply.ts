import { createContext, useContext } from 'react'

import type { Thresholds } from '../../../shared/position-checks.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { Exposure } from './kinds/types.ts'

/**
 * **What every card form on the month page is handed besides its card** — the account, its instruments and figures,
 * and the images a card already has. Provided once by `MonthPage`, read by `CardFormBody`: by the card dialog, and by
 * the send dialog's «اصلاح», which opens the same form inside itself (PLAN-2 item 2, D-767) from a card's actions,
 * far below the page that holds these. Exactly what `CardFormDialog` used to take as props, and the page's re-read
 * its `onSaved` ran.
 */
export interface CardFormSupply {
  readonly accountId: string
  readonly instruments: readonly Instrument[]
  /** The balance a NEW card's risk percentage is measured against; an existing card uses its own (Part 3 §14). */
  readonly balanceMinor: number | null
  readonly currency: string
  readonly thresholds: Thresholds
  readonly exposure: Exposure
  /** The images a card being edited already has, from the day the list is showing. */
  readonly imagesOf: (cardId: string) => readonly CardImage[]
  /** The page's re-read after a card is written — what the card dialog's `onSaved` does, for a form saved elsewhere. */
  readonly afterWrite: () => void
}

export const CardFormSupplyContext = createContext<CardFormSupply | null>(null)

/** A card form outside the month page has nothing to price or size against — a wiring mistake, said loudly. */
export function useCardFormSupply(): CardFormSupply {
  const supply = useContext(CardFormSupplyContext)
  if (supply === null) throw new Error('A card form was rendered outside the month page, which supplies its account')
  return supply
}
