import { createContext, useContext, type DragEvent, type MouseEvent } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import type { ChipDrag } from '../../design/index.ts'
import type { LinePlace, MoveOffer, Neighbours } from '../feed-move/index.ts'

/** What the day's list offers its rows for nesting — `AttachLayer` makes it; a leaf, so what it draws may read it. */
export interface Nesting {
  /** The kind chip's drag handlers for a card he may move, or nothing — a #live is placed by its trade. */
  readonly dragOf: (card: Card) => ChipDrag | undefined
  /** A row's drop handlers, its mark while a card it may take is over it, and its own menu (UX-12 item 7). */
  readonly rowOf: (card: Card) => RowDrop
  /** Where on this row the dragged card's line is drawn (FEED-MOVE-1) — null on every row but one, and on that one while a card takes the drop. */
  readonly lineOf: (card: Card) => LinePlace | null
  /** The older cards this one may go under — the one it is under included. */
  readonly parentsOf: (card: Card) => readonly Card[]
  readonly attach: (card: Card, parent: Card) => void
  readonly detach: (card: Card) => void
  /** What its «…» offers of moving it in the list (FEED-MOVE-1) — read while the menu is open, never per row. */
  readonly stepsOf: (card: Card) => MoveOffer
  /** One of those steps: the card moves, and stays in sight with the keyboard on it. */
  readonly step: (card: Card, gap: Neighbours) => void
}

export interface RowDrop {
  readonly onDragOver: (event: DragEvent<HTMLElement>) => void
  readonly onDragLeave: (event: DragEvent<HTMLElement>) => void
  readonly onDrop: (event: DragEvent<HTMLElement>) => void
  readonly onContextMenu: (event: MouseEvent<HTMLElement>) => void
  readonly 'data-drop-target'?: ''
  readonly 'data-insertion'?: ''
}

export const NestingContext = createContext<Nesting | null>(null)

/** The day's nesting, or null outside a list that offers it (a mechanical day, SIM-4). */
export const useNesting = (): Nesting | null => useContext(NestingContext)
