import type { ReactNode } from 'react'

import type { RowSlots } from './kinds/rowSlots.ts'
import type { CardSeed } from './kinds/types.ts'

/** **A new card on one row, saved with no form opened** — the page hands the component down, so a module draws it and imports no form. */
export interface CardRowProps {
  readonly seed: CardSeed
  /** The day page it stands on. */
  readonly day: string
  readonly slots: RowSlots
}
export type CardRow = (props: CardRowProps) => ReactNode
