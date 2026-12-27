import { useState } from 'react'

import { kindFilledFrom } from '../../../shared/card-kinds/index.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useToast } from '../../design/index.ts'
import { CALCULATOR_WORDS } from '../calculator/locale/index.ts'
import type { CardFormTarget } from '../cards/CardFormDialog.tsx'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import { draftKey, draftSlot } from '../cards/draft.ts'
import { keepsBlockDraft } from '../cards/index.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { forgetDraft } from '../cards/useCardDraft.ts'

/**
 * **"Create #plan from this calculation", and the second scenario after it** (PLAN-1, owner's instruction
 * 2026-10-13). The page's half of the button: what the card dialog is asked to open, and what is remembered between
 * one plan and the next while the calculator stays open. A hook beside `useMonthData`, for that file's reason — the
 * page is at its length ceiling.
 *
 * ## Nothing is written here
 *
 * The press opens the ordinary plan form with the calculation in its boxes (`planSeedOf`). The save is the form's, on
 * his Ctrl+Enter, like any card; cancelled, nothing exists.
 *
 * ## The kind is asked of the registry, never named
 *
 * A calculation becomes the card a pending order becomes — the intention before the fact — so this asks the registry
 * the question the day sync asks (`kindFilledFrom('ORDER', 'opening')`) and names no kind (rule 7).
 *
 * ## Two scenarios from one sitting
 *
 * The calculator stays open behind the form. Once a plan is saved from it, the next plan made from it is offered that
 * plan as its either/or alternative (`suggested`) — a starting value in the form's box, which he can clear. Closing
 * the calculator forgets it: the next sitting is another analysis. Each plan saved from it is a toast, which says that
 * another may follow (D-818).
 *
 * ## The draft slot
 *
 * A seeded form on the bare `new:<kind>` slot is silently overwritten by a stale draft (`draft.ts`). So this form has
 * a slot of its own, and each press empties it first: the numbers on screen are this calculation's, never the last
 * one's. What that costs is said plainly: a reload while this form is open does not bring it back, because nothing
 * reopens the calculator it came from.
 *
 * **A pasted plan block opens the same way, in a slot of its own** (SCAN-2, D-1267): what that slot holds is kept only when it
 * is this very block's draft. It is no calculation: no «سناریوی دوم», no toast of the calculator's — its card opens unfolded.
 */
const CALCULATOR_SLOT = 'calculator'

export function usePlanFromCalculator({ accountId, day, composing, compose, folds }: {
  accountId: string
  /** The day the plan is filed under: the selected tab, or today when none is. */
  day: string
  composing: CardFormTarget | null
  compose: (target: CardFormTarget) => void
  /** The day's folds: a plan this button made opens after its save, its «ارسال» in reach (PLAN-3, S2). */
  folds?: Pick<CardFolds, 'setFolded'>
}) {
  /** The plan the calculation before this one was saved as, while the calculator stays open. */
  const [lastPlan, setLastPlan] = useState<string | null>(null)
  const words = useWords(CALCULATOR_WORDS)
  const say = useToast()
  const definition = kindFilledFrom('ORDER', 'opening')
  const seeded = composing?.mode === 'seeded'
  const fromCalculator = seeded && composing.slot === CALCULATOR_SLOT

  return {
    /** Absent when no kind takes a calculation: the calculator then shows no button. */
    start: definition === null ? undefined : (seed: CardSeed, slot = CALCULATOR_SLOT): void => {
      const key = draftKey(accountId, day, draftSlot(undefined, definition.id, slot))
      if (!keepsBlockDraft(key, seed.outside?.block_sha256)) forgetDraft(key)
      compose({ mode: 'seeded', kind: definition.id, seed, slot })
    },
    /** Offered to the form as the new plan's alternative — only to a form this button opened. */
    suggested: fromCalculator ? lastPlan : null,
    /** A card was saved: remembered, and said, when it is this button's plan. */
    onSaved: (cardId: string): void => {
      if (!seeded) return
      folds?.setFolded(cardId, false)
      if (!fromCalculator) return
      setLastPlan(cardId)
      say({ key: 'calculator-plan', tone: 'success', text: words.planSaved })
    },
    /** The calculator closed: the sitting is over. */
    forget: (): void => { setLastPlan(null) },
  }
}
