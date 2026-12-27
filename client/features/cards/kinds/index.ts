import { getCardKind } from '../../../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../../../shared/card-kinds/types.ts'
import type { Language } from '../../../app/language.ts'
import { useLanguage, wordsFor } from '../../../app/locale/useWords.ts'
import type { KindChip } from '../../../design/index.ts'
import { FirstLine, NoLine, PositionLine } from '../fold/CardSummary.tsx'
import { AnalysisForm } from './analysis/Form.tsx'
import { AnalysisLine, AnalysisView } from './analysis/View.tsx'
import { BalanceForm } from './balance/Form.tsx'
import { BalanceOperationView } from './balance/View.tsx'
import { LiveForm } from './live/Form.tsx'
import { LiveView } from './live/View.tsx'
import { NoteForm } from './note/Form.tsx'
import { NoteView } from './note/View.tsx'
import { PlanForm, PlanRow, PlanSlides } from './plan/Form.tsx'
import { PlanView } from './plan/View.tsx'
import { ResultForm } from './result/Form.tsx'
import { ResultView } from './result/View.tsx'
import { TradeForm } from './trade/Form.tsx'
import { TradeSummary } from './trade/Summary.tsx'
import { TradeView } from './trade/View.tsx'
import { KIND_WORDS, kindNameOf } from './names.ts'
import type { CardFormProps, CardKindUi, CardRowUiProps } from './types.ts'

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
  ANALYSIS: { entry: 'form', View: AnalysisView, Form: AnalysisForm, Summary: AnalysisLine, words: KIND_WORDS.ANALYSIS },
  PLAN: { entry: 'form', View: PlanView, Form: PlanForm, Slides: PlanSlides, Row: PlanRow, Summary: PositionLine, words: KIND_WORDS.PLAN },
  TRADE: { entry: 'form', View: TradeView, Form: TradeForm, Summary: TradeSummary, words: KIND_WORDS.TRADE },
  RESULT: { entry: 'form', View: ResultView, Form: ResultForm, Summary: NoLine, words: KIND_WORDS.RESULT },
  NOTE: { entry: 'form', View: NoteView, Form: NoteForm, Summary: FirstLine, words: KIND_WORDS.NOTE },
  // A deposit or a withdrawal (23B-4): written by a sync only; its form edits his text and images (23B-5, D-360).
  BALANCE: { entry: 'sync-only', View: BalanceOperationView, Form: BalanceForm, Summary: NoLine, words: KIND_WORDS.BALANCE },
  // A moment of an open trade (LIVE-1): made by the journal from his edit; its form edits his text and images (D-360).
  LIVE: { entry: 'automatic', View: LiveView, Form: LiveForm, Summary: FirstLine, words: KIND_WORDS.LIVE },
} as const satisfies Record<CardKindId, CardKindUi>

export function getCardKindUi(id: CardKindId): CardKindUi {
  return CARD_KIND_UI[id]
}

/** What a kind is called on screen, and the hook for it — from its words alone (`names.ts`, D-1177). */
export { kindNameOf, useKindName } from './names.ts'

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

/** **A kind's new card asked one slide at a time** — «پلن سریع» (FAST-PLAN-1, D-1213) — or null for a kind with its form alone. */
export function slidesOf(id: CardKindId): ((props: CardFormProps) => React.ReactNode) | null {
  const ui = getCardKindUi(id)
  return ui.entry === 'form' ? (ui.Slides ?? null) : null
}

/** **A kind's new card on one row, from values handed to it** (SCAN-2, D-1271) — or null for a kind with none. */
export function rowOf(id: CardKindId): ((props: CardRowUiProps) => React.ReactNode) | null {
  const ui = getCardKindUi(id)
  return ui.entry === 'form' ? (ui.Row ?? null) : null
}
