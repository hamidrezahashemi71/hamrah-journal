import { useState } from 'react'

import { initialFolds, isFolded, setAllFolded, setFolded } from './folds.ts'

/**
 * The fold state of the day on screen (14c §5, D-209; the preference removed on day 17 §5).
 *
 * **A day opens folded, always.** 14c made that a stored choice — "Start folded", `hamrah.cards.collapsed` — and a
 * week of use answered the question: he wants the scannable list every time, and a checkbox to say so is a setting
 * nobody needs. Fold all and Unfold all are the controls that act now; each card's chevron is unchanged.
 */
export function useCardFolds() {
  const [folds, setFolds] = useState(() => initialFolds(true))

  return {
    isFolded: (cardId: string): boolean => isFolded(folds, cardId),
    setFolded: (cardId: string, folded: boolean): void => {
      setFolds((current) => setFolded(current, cardId, folded))
    },
    setAll: (folded: boolean): void => { setFolds(setAllFolded(folded)) },
  }
}

export type CardFolds = ReturnType<typeof useCardFolds>
