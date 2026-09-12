import type { CardKindId } from '../../../../shared/card-kinds/types.ts'
import { AnalysisForm } from './analysis/Form.tsx'
import { AnalysisView } from './analysis/View.tsx'
import { NoteForm } from './note/Form.tsx'
import { NoteView } from './note/View.tsx'
import { PlanForm } from './plan/Form.tsx'
import { PlanView } from './plan/View.tsx'
import { ResultForm } from './result/Form.tsx'
import { ResultView } from './result/View.tsx'
import { TradeForm } from './trade/Form.tsx'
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
 * proves every registered kind really has a View and a Form. Adding a fifth kind is: a folder
 * here, a line below, and the shared definition — nothing else.
 *
 * The `Form` half is what answers the second of the three "which kind?" questions a create flow
 * asks. The other two are answered by iterating the shared registry (the kind picker) and by each
 * Form building its own payload (D-046) — so none of the three is a `switch`.
 */
export const CARD_KIND_UI = {
  ANALYSIS: { View: AnalysisView, Form: AnalysisForm },
  PLAN: { View: PlanView, Form: PlanForm },
  TRADE: { View: TradeView, Form: TradeForm },
  RESULT: { View: ResultView, Form: ResultForm },
  NOTE: { View: NoteView, Form: NoteForm },
} as const satisfies Record<CardKindId, CardKindUi>

export function getCardKindUi(id: CardKindId): CardKindUi {
  return CARD_KIND_UI[id]
}
