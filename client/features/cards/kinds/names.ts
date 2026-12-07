import type { CardKindId } from '../../../../shared/card-kinds/types.ts'
import type { Language } from '../../../app/language.ts'
import { useLanguage, wordsFor, type LocalePair } from '../../../app/locale/useWords.ts'
import analysisEn from './analysis/locale/en.ts'
import analysisFa from './analysis/locale/fa.ts'
import balanceEn from './balance/locale/en.ts'
import balanceFa from './balance/locale/fa.ts'
import liveEn from './live/locale/en.ts'
import liveFa from './live/locale/fa.ts'
import noteEn from './note/locale/en.ts'
import noteFa from './note/locale/fa.ts'
import planEn from './plan/locale/en.ts'
import planFa from './plan/locale/fa.ts'
import resultEn from './result/locale/en.ts'
import resultFa from './result/locale/fa.ts'
import tradeEn from './trade/locale/en.ts'
import tradeFa from './trade/locale/fa.ts'
import type { KindWords } from './words.ts'

/**
 * **Each kind's own words, apart from its views** (SEARCH-1, D-1177) — the registry (`index.ts`) reads them from here, and
 * so does a feature that only names a kind: through the cards door it gets the words alone, never the views, whose
 * features import the door back (a cycle the import ratchet refuses). Still one table in the kinds' folder: a fifth kind
 * adds its pair here and its row in `index.ts`, and the compiler asks for both.
 */
export const KIND_WORDS = {
  ANALYSIS: { en: analysisEn, fa: analysisFa },
  PLAN: { en: planEn, fa: planFa },
  TRADE: { en: tradeEn, fa: tradeFa },
  RESULT: { en: resultEn, fa: resultFa },
  NOTE: { en: noteEn, fa: noteFa },
  BALANCE: { en: balanceEn, fa: balanceFa },
  LIVE: { en: liveEn, fa: liveFa },
} as const satisfies Record<CardKindId, LocalePair<KindWords>>

/**
 * **What a kind is called on screen** (UX-11 item 5, D-1040) — its chip, the picker, the filter, the lists and every
 * sentence that names one. A lookup in the kinds' own words, never a `switch`; the hashtag is the exports' token only.
 */
export function kindNameOf(id: CardKindId, language: Language): string {
  return wordsFor(KIND_WORDS[id], language).name
}

/** `kindNameOf` in the language in force, for a component that names several kinds (a hook — called once, used in a loop). */
export function useKindName(): (id: CardKindId) => string {
  const language = useLanguage()
  return (id) => kindNameOf(id, language)
}
