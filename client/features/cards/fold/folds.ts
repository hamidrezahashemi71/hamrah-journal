/**
 * **Which cards are folded in the view on screen** (14c §5) — pure, so it is tested without React.
 *
 * Held as a base and the cards that differ from it, rather than as a set of folded ids: "fold all" then means the
 * same thing for a card that loads a moment later, and a press is one flip. Nothing here is stored (D-209) — the one
 * density remembered, «فشرده», is `density.ts`'s (D-1064).
 *
 * **Three densities since UX-11 item 15** (D-1064): every card open, every card folded to its header and summary, or
 * every card one row — «فشرده», its header alone. A card pressed since is the other of open and closed: open where the
 * base closes it (folded or compact), folded where the base opens it. Closing a card in compact puts it back in compact.
 */
export type Density = 'open' | 'folded' | 'compact'

export interface Folds {
  /** What a card nobody has pressed shows — the density at load, or the last of the three pressed. */
  readonly base: Density
  /** The cards pressed since, each the other of open and closed from `base`. */
  readonly flipped: ReadonlySet<string>
}

export function initialFolds(base: Density): Folds {
  return { base, flipped: new Set() }
}

/** What one card shows: the base, or — pressed since — open where the base closes it and folded where it opens it. */
export function shownOf(folds: Folds, cardId: string): Density {
  if (!folds.flipped.has(cardId)) return folds.base
  return folds.base === 'open' ? 'folded' : 'open'
}

/** Folded or compact: anything but open. The list's one question for a card's history and its fetches. */
export function isFolded(folds: Folds, cardId: string): boolean {
  return shownOf(folds, cardId) !== 'open'
}

/** One card opened or closed — closed is the base where the base closes; every other card untouched. */
export function setFolded(folds: Folds, cardId: string, folded: boolean): Folds {
  const flipped = new Set(folds.flipped)
  if (folded === (folds.base !== 'open')) flipped.delete(cardId)
  else flipped.add(cardId)
  return { base: folds.base, flipped }
}

/** Fold all, unfold all, or compact: every card alike, whatever was pressed before. */
export function setAllFolded(density: Density): Folds {
  return initialFolds(density)
}
