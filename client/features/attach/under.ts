import { createContext, useContext } from 'react'

import type { CardKindId } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'

/**
 * **A card made under another, from that card** (UX-12 item 7, D-1115; the owner's rulings of 2026-11-23 14:46) — how the
 * page opens the form: the day panel's, or nothing where none can be (no day selected). A leaf: it imports no feature.
 */
export type ComposeUnder = (kind: CardKindId, parent: Card) => void

export const ComposeUnderContext = createContext<ComposeUnder | undefined>(undefined)

export const useComposeUnder = (): ComposeUnder | undefined => useContext(ComposeUnderContext)

/**
 * **Whose menu a right click is** — the journal's only on the card's ground and header: never with Shift held (the way back
 * to the browser's anywhere), never while he has text selected (copy, search), never on what has a menu of its own — his
 * words, a picture («Copy image»), a link, a button, a field, a dialog standing inside the card (`own`).
 */
export function journalMenuOn(press: { readonly shift: boolean; readonly selection: boolean; readonly own: boolean }): boolean {
  return !press.shift && !press.selection && !press.own
}
