/**
 * **Which cards are folded in the view on screen** (14c §5) — pure, so it is tested without React.
 *
 * Held as a base and the cards that differ from it, rather than as a set of folded ids: "fold all" then means the
 * same thing for a card that loads a moment later, and a press is one flip. Nothing here is stored (D-209).
 */
export interface Folds {
  /** Whether a card nobody has pressed is folded — the preference at load, or the last fold all / unfold all. */
  readonly base: boolean
  /** The cards pressed since, each the opposite of `base`. */
  readonly flipped: ReadonlySet<string>
}

export function initialFolds(startFolded: boolean): Folds {
  return { base: startFolded, flipped: new Set() }
}

export function isFolded(folds: Folds, cardId: string): boolean {
  return folds.base !== folds.flipped.has(cardId)
}

/** One card to the state asked for; every other card untouched. */
export function setFolded(folds: Folds, cardId: string, folded: boolean): Folds {
  const flipped = new Set(folds.flipped)
  if (folded === folds.base) flipped.delete(cardId)
  else flipped.add(cardId)
  return { base: folds.base, flipped }
}

/** Fold all, or unfold all: every card alike, whatever was pressed before. */
export function setAllFolded(folded: boolean): Folds {
  return initialFolds(folded)
}
