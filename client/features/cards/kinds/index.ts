import type { CardKindId } from '../../../../shared/card-kinds/types.ts'
import { AnalysisView } from './analysis/View.tsx'
import { NoteView } from './note/View.tsx'
import { ResultView } from './result/View.tsx'
import { TradeView } from './trade/View.tsx'
import type { CardKindUi } from './types.ts'

/**
 * The client half of the card-kind registry (ARCHITECTURE.md §3).
 *
 * This file and `shared/card-kinds/` are the only two places in the codebase permitted to know
 * the kinds by name — the lint rule enforces it. Everything else, `CardList` included, reads a
 * View out of here and renders it.
 *
 * `Record<CardKindId, CardKindUi>` makes a missing registration a compile error, and a guard test
 * proves every registered kind really has a View. Adding a fifth kind is: a folder here, a line
 * below, and the shared definition — nothing else.
 */
export const CARD_KIND_UI = {
  ANALYSIS: { View: AnalysisView },
  TRADE: { View: TradeView },
  RESULT: { View: ResultView },
  NOTE: { View: NoteView },
} as const satisfies Record<CardKindId, CardKindUi>

export function getCardKindUi(id: CardKindId): CardKindUi {
  return CARD_KIND_UI[id]
}
