import { useState } from 'react'

import { readDensity, writeDensity } from './density.ts'
import { initialFolds, isFolded, setAllFolded, setFolded, shownOf, type Density } from './folds.ts'

/**
 * The fold state of the day on screen (14c §5, D-209; the preference removed on day 17 §5).
 *
 * **A day opens folded, always** — unless his last choice was «فشرده» (UX-11 item 15, his answer of 2026-11-22,
 * D-1064): then compact, the one density remembered (`density.ts`). 14c made "Start folded" a stored choice and a week
 * of use answered it: he wants the scannable list every time. Fold all, unfold all and compact act now; each card's
 * chevron is unchanged.
 */
export function useCardFolds() {
  const [folds, setFolds] = useState(() => initialFolds(readDensity(() => window.localStorage)))

  return {
    /** The density in force — the base the day bar's group shows pressed. */
    density: folds.base,
    isFolded: (cardId: string): boolean => isFolded(folds, cardId),
    shownOf: (cardId: string): Density => shownOf(folds, cardId),
    setFolded: (cardId: string, folded: boolean): void => {
      setFolds((current) => setFolded(current, cardId, folded))
    },
    setAll: (density: Density): void => {
      writeDensity(() => window.localStorage, density)
      setFolds(setAllFolded(density))
    },
  }
}

export type CardFolds = ReturnType<typeof useCardFolds>
