import type { CardKindId } from '../../../../shared/card-kinds/types.ts'
import { FirstLine, NoLine, PositionLine } from '../fold/CardSummary.tsx'
import { AnalysisForm } from './analysis/Form.tsx'
import analysisEn from './analysis/locale/en.ts'
import analysisFa from './analysis/locale/fa.ts'
import { AnalysisView } from './analysis/View.tsx'
import balanceEn from './balance/locale/en.ts'
import balanceFa from './balance/locale/fa.ts'
import { BalanceOperationView } from './balance/View.tsx'
import { NoteForm } from './note/Form.tsx'
import noteEn from './note/locale/en.ts'
import noteFa from './note/locale/fa.ts'
import { NoteView } from './note/View.tsx'
import { PlanForm } from './plan/Form.tsx'
import planEn from './plan/locale/en.ts'
import planFa from './plan/locale/fa.ts'
import { PlanView } from './plan/View.tsx'
import { ResultForm } from './result/Form.tsx'
import resultEn from './result/locale/en.ts'
import resultFa from './result/locale/fa.ts'
import { ResultView } from './result/View.tsx'
import { TradeForm } from './trade/Form.tsx'
import tradeEn from './trade/locale/en.ts'
import tradeFa from './trade/locale/fa.ts'
import { TradeView } from './trade/View.tsx'
import type { CardFormProps, CardKindUi } from './types.ts'

/**
 * The client half of the card-kind registry (ARCHITECTURE.md §3).
 *
 * This file and `shared/card-kinds/` are the only two places in the codebase permitted to know
 * the kinds by name — the lint rule enforces it. Everything else, `CardList` included, reads a
 * View out of here and renders it.
 *
 * `Record<CardKindId, CardKindUi>` makes a missing registration a compile error, and a guard test
 * proves every registered kind really has a View and a Form. Adding a fifth kind is: a folder
 * here, a line below, and the shared definition — nothing else. The folder now holds the kind's
 * words too, in `locale/en.ts` and `locale/fa.ts` (D-163), so it is still one folder.
 *
 * The `Form` half is what answers the second of the three "which kind?" questions a create flow
 * asks. The other two are answered by iterating the shared registry (the kind picker) and by each
 * Form building its own payload (D-046) — so none of the three is a `switch`.
 *
 * `Summary` is what a folded card keeps (14c §3): a plan and a trade keep their position, prose kinds their first
 * line, and a result nothing more than its header, which already carries the money.
 */
export const CARD_KIND_UI = {
  ANALYSIS: { entry: 'form', View: AnalysisView, Form: AnalysisForm, Summary: FirstLine, words: { en: analysisEn, fa: analysisFa } },
  PLAN: { entry: 'form', View: PlanView, Form: PlanForm, Summary: PositionLine, words: { en: planEn, fa: planFa } },
  TRADE: { entry: 'form', View: TradeView, Form: TradeForm, Summary: PositionLine, words: { en: tradeEn, fa: tradeFa } },
  RESULT: { entry: 'form', View: ResultView, Form: ResultForm, Summary: NoLine, words: { en: resultEn, fa: resultFa } },
  NOTE: { entry: 'form', View: NoteView, Form: NoteForm, Summary: FirstLine, words: { en: noteEn, fa: noteFa } },
  // A deposit or a withdrawal (23B-4): written by a sync only, so it has no form. Its header carries the amount.
  BALANCE: { entry: 'sync-only', View: BalanceOperationView, Summary: NoLine, words: { en: balanceEn, fa: balanceFa } },
} as const satisfies Record<CardKindId, CardKindUi>

export function getCardKindUi(id: CardKindId): CardKindUi {
  return CARD_KIND_UI[id]
}

/**
 * **The form a kind is written and edited with** (23B-4). A kind only a sync writes has none, and nothing offers to
 * open one — the picker, the digits and the edit control all ask `entry` first — so reaching here for it is a defect,
 * and it fails loudly rather than open an empty dialog.
 */
export function formOf(id: CardKindId): (props: CardFormProps) => React.ReactNode {
  const ui: CardKindUi = CARD_KIND_UI[id]
  if (ui.entry !== 'form') throw new Error(`${id} is written by a sync only, and has no form`)
  return ui.Form
}
