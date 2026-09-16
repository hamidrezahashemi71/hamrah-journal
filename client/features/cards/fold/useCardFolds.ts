import { useState } from 'react'

import { initialFolds, isFolded, setAllFolded, setFolded } from './folds.ts'
import { readStartFolded, resolveStartFolded, writeStartFolded } from './foldPreference.ts'

/**
 * The fold state of the day on screen, and the one stored preference beside it (14c §5, D-209).
 *
 * The preference decides how the view **opens** and nothing else: ticking it stores the choice for the next load
 * and leaves the cards on screen as they are — Fold all and Unfold all are the controls that act now.
 */
export function useCardFolds() {
  const [startFolded, setStartFoldedState] = useState(() =>
    resolveStartFolded(readStartFolded(() => window.localStorage)),
  )
  const [folds, setFolds] = useState(() => initialFolds(startFolded))

  return {
    isFolded: (cardId: string): boolean => isFolded(folds, cardId),
    setFolded: (cardId: string, folded: boolean): void => {
      setFolds((current) => setFolded(current, cardId, folded))
    },
    setAll: (folded: boolean): void => { setFolds(setAllFolded(folded)) },
    startFolded,
    /** A refused write leaves the box as it was: a choice that will not survive a reload is not shown as made. */
    setStartFolded: (next: boolean): void => {
      if (writeStartFolded(() => window.localStorage, next)) setStartFoldedState(next)
    },
  }
}

export type CardFolds = ReturnType<typeof useCardFolds>
