import { CARD_KIND_LIST, kindSettledBy, type CardKindId } from '../card-kinds/index.ts'
import { NO_SETUP_ID } from '../schemas/setup.ts'

/**
 * **Which trades are asked «چه چیزی مرا وارد کرد؟»** (HOUG-1 item 6 as amended; the owner's N of 2026-11-19). Pure.
 *
 * Asked on a trade of the main path (the built-in play), a trade never tagged, a trade with no plan, and a trade of a
 * book play whose plan was written fewer than `TRIGGER_PLAN_AGE_MIN` minutes before the fill — "a plan written at the
 * entry". A trade not stamped (its plan age unknown) is asked: unknown is never read as "planned long before".
 */
export const TRIGGER_PLAN_AGE_MIN = 15

/** A trade's play as the question reads it: the built-in main path, never tagged, or one of his book's plays. */
export type PlayKind = 'MAIN' | 'UNTAGGED' | 'BOOK'

export function playKindOf(setupId: string | null): PlayKind {
  if (setupId === null) return 'UNTAGGED'
  return setupId === NO_SETUP_ID ? 'MAIN' : 'BOOK'
}

export function asksTrigger(play: PlayKind, planAgeMin: number | null): boolean {
  return play !== 'BOOK' || planAgeMin === null || planAgeMin < TRIGGER_PLAN_AGE_MIN
}

/**
 * **The kinds the questions after a result are asked about** — those another kind settles (a result settles a trade),
 * read off the registry's `settles`, never a kind named here (CLAUDE.md rule 7). The answers' writes refuse any other.
 */
export const ASKED_KINDS: readonly CardKindId[] = CARD_KIND_LIST.filter((kind) => kindSettledBy(kind.id) !== null).map((kind) => kind.id)

export const isAskedKind = (kind: CardKindId): boolean => ASKED_KINDS.includes(kind)
