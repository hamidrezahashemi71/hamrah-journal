import { getCardKind } from '../../../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../../../shared/card-kinds/types.ts'
import type { Language } from '../../../app/language.ts'
import { useLanguage, wordsFor } from '../../../app/locale/useWords.ts'
import type { KindChip } from '../../../design/index.ts'
import { FirstLine, NoLine, PositionLine } from '../fold/CardSummary.tsx'
import { AnalysisForm } from './analysis/Form.tsx'
import analysisEn from './analysis/locale/en.ts'
import analysisFa from './analysis/locale/fa.ts'
import { AnalysisLine, AnalysisView } from './analysis/View.tsx'
import { BalanceForm } from './balance/Form.tsx'
import balanceEn from './balance/locale/en.ts'
import balanceFa from './balance/locale/fa.ts'
import { BalanceOperationView } from './balance/View.tsx'
import { LiveForm } from './live/Form.tsx'
import liveEn from './live/locale/en.ts'
import liveFa from './live/locale/fa.ts'
import { LiveView } from './live/View.tsx'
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
import { TradeSummary } from './trade/Summary.tsx'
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
 * `Summary` is what a folded card keeps (14c §3): a plan keeps its position, a trade its position and its review line, prose kinds their first
 * line, and a result nothing more than its header, which already carries the money.
 */
export const CARD_KIND_UI = {
  ANALYSIS: { entry: 'form', View: AnalysisView, Form: AnalysisForm, Summary: AnalysisLine, words: { en: analysisEn, fa: analysisFa } },
  PLAN: { entry: 'form', View: PlanView, Form: PlanForm, Summary: PositionLine, words: { en: planEn, fa: planFa } },
  TRADE: { entry: 'form', View: TradeView, Form: TradeForm, Summary: TradeSummary, words: { en: tradeEn, fa: tradeFa } },
  RESULT: { entry: 'form', View: ResultView, Form: ResultForm, Summary: NoLine, words: { en: resultEn, fa: resultFa } },
  NOTE: { entry: 'form', View: NoteView, Form: NoteForm, Summary: FirstLine, words: { en: noteEn, fa: noteFa } },
  // A deposit or a withdrawal (23B-4): written by a sync only; its form edits his text and images (23B-5, D-360).
  BALANCE: { entry: 'sync-only', View: BalanceOperationView, Form: BalanceForm, Summary: NoLine, words: { en: balanceEn, fa: balanceFa } },
  // A moment of an open trade (LIVE-1): made by the journal from his edit; its form edits his text and images (D-360).
  LIVE: { entry: 'automatic', View: LiveView, Form: LiveForm, Summary: FirstLine, words: { en: liveEn, fa: liveFa } },
} as const satisfies Record<CardKindId, CardKindUi>

export function getCardKindUi(id: CardKindId): CardKindUi {
  return CARD_KIND_UI[id]
}

/**
 * **What a kind is called on screen** (UX-11 item 5, D-1040) — its chip, the picker, the filter, the lists and every
 * sentence that names one. A lookup in the kinds' own words, never a `switch`; the hashtag is the exports' token only.
 */
export function kindNameOf(id: CardKindId, language: Language): string {
  return wordsFor(CARD_KIND_UI[id].words, language).name
}

/** `kindNameOf` in the language in force, for a component that names several kinds (a hook — called once, used in a loop). */
export function useKindName(): (id: CardKindId) => string {
  const language = useLanguage()
  return (id) => kindNameOf(id, language)
}

/**
 * **A kind inside a sentence** (his §137 Q4, 2026-11-20): English a lower-case noun, plural unless the count is one — "2
 * plans were drawn from this analysis"; Farsi the label, uninflected by a number. Chips and lists say `kindNameOf`.
 */
export function kindNounOf(id: CardKindId, language: Language, count = 1): string {
  const noun = wordsFor(CARD_KIND_UI[id].words, language).noun
  return count === 1 ? noun.one : noun.other
}

/** `kindNounOf` in the language in force. */
export function useKindNoun(): (id: CardKindId, count?: number) => string {
  const language = useLanguage()
  return (id, count) => kindNounOf(id, language, count)
}

/** The chip a card's header draws (`CardShell`'s `kind`): its id, its name in the language in force, its accent. */
export function kindChipOf(id: CardKindId, language: Language): KindChip {
  return { id, name: kindNameOf(id, language), accent: getCardKind(id).accent }
}

/**
 * **The form a kind is written and edited with** (23B-4). Since 23B-5 every kind has one (D-360): a kind only a sync
 * writes is edited with it — his text and images — and never opened for a new card, because the picker and the digits
 * offer `entry: 'form'` kinds only (`WRITABLE_KIND_LIST`).
 */
export function formOf(id: CardKindId): (props: CardFormProps) => React.ReactNode {
  return CARD_KIND_UI[id].Form
}
