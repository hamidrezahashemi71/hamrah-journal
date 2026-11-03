import { CARD_KIND_LIST, getCardKind } from './index.ts'
import type { CardKindId } from './types.ts'

/**
 * **Which card a card may be recorded from.** D-091's rule, built on 11c′ — the day the link became
 * writable and the rule stopped being inert.
 *
 * The DDL holds what it can see: `from_plan_card_id` references a real card (`REFERENCES cards(id)`)
 * and only a TRADE carries one (a CHECK). What a CHECK cannot see is **the other row**, and two facts
 * about it matter:
 *
 * 1. **Its kind.** A trade recorded "from" a note, an analysis or a result links to something that
 *    was never an intention, and *"did I do what I said?"* is then answered against a chart read or a
 *    P&L line — confidently, and wrongly. The kind it must be is `linkedFrom` on the registry, so this
 *    file does not name one either.
 * 2. **Its account.** A link across accounts puts one account's plan into another's journal, and the
 *    later plan-versus-trade question would compare a prop challenge's intention with a live
 *    account's execution.
 *
 * Pure, and in `shared/` because two callers need the same answer: the repository, before an INSERT,
 * and the backup validator, before a restore touches the disk (D-074). Two copies of this rule would
 * be the two-money-parsers defect with a foreign key in it (D-022).
 */

/** Just enough of the card being written to judge its link. */
export interface LinkingCard {
  readonly id: string
  readonly kind: CardKindId
  readonly account_id: string
  readonly from_plan_card_id: string | null
}

/** Just enough of the card it points at. `null` when no such card exists. */
export interface LinkTarget {
  readonly kind: CardKindId
  readonly account_id: string
}

/**
 * Why this link is refused, in a sentence a person can act on — or `null` when it is allowed.
 *
 * A card with no link is always allowed: most trades were never planned in the app, and the two he
 * back-filled by hand predate plans entirely.
 */
export function planLinkRefusal(card: LinkingCard, target: LinkTarget | null): string | null {
  const linkedId = card.from_plan_card_id
  if (linkedId === null) return null

  const definition = getCardKind(card.kind)
  const source = definition.linkedFrom
  // Belt and braces with D-015, which already forces the column NULL on a kind that does not declare
  // it. Stated here too so that this function is correct on its own, whoever calls it.
  if (source === null) {
    return `a ${definition.label.toLowerCase()} is not recorded from another card`
  }

  const sourceLabel = getCardKind(source).label.toLowerCase()

  if (linkedId === card.id) {
    return `a ${definition.label.toLowerCase()} cannot be recorded from itself`
  }
  if (target === null) {
    return `the ${sourceLabel} this ${definition.label.toLowerCase()} was recorded from (${linkedId}) does not exist`
  }
  if (target.kind !== source) {
    return (
      `a ${definition.label.toLowerCase()} can only be recorded from a ${sourceLabel}, ` +
      `and ${linkedId} is a ${getCardKind(target.kind).label.toLowerCase()}`
    )
  }
  if (target.account_id !== card.account_id) {
    return `the ${sourceLabel} ${linkedId} belongs to a different account`
  }

  return null
}

/** Just enough of a card to judge the trade it says it settles. */
export interface SettlingCard {
  readonly id: string
  readonly kind: CardKindId
  readonly account_id: string
  readonly settles_card_id: string | null
}

/**
 * **Which card a card may settle** (0014, day 23B-1c) — `planLinkRefusal`'s rule for the second link column,
 * read off `settles` instead of `linkedFrom`. The DDL holds that only a RESULT carries one and that it points
 * at a real card; what it cannot see is that card's **kind** (a result settling a note settles nothing) and
 * its **account**. The repository asks before an INSERT, and the backup validator before a restore.
 */
export function settlesLinkRefusal(card: SettlingCard, target: LinkTarget | null): string | null {
  const linkedId = card.settles_card_id
  if (linkedId === null) return null

  const definition = getCardKind(card.kind)
  const label = definition.label.toLowerCase()
  const settled = definition.settles
  if (settled === null) return `a ${label} does not settle another card`

  const settledLabel = getCardKind(settled).label.toLowerCase()
  if (linkedId === card.id) return `a ${label} cannot settle itself`
  if (target === null) return `the ${settledLabel} this ${label} settles (${linkedId}) does not exist`
  if (target.kind !== settled) {
    return `a ${label} can only settle a ${settledLabel}, and ${linkedId} is a ${getCardKind(target.kind).label.toLowerCase()}`
  }
  if (target.account_id !== card.account_id) return `the ${settledLabel} ${linkedId} belongs to a different account`

  return null
}

/** Just enough of a card to judge the card it says it was drawn from. */
export interface DrawnCard {
  readonly id: string
  readonly kind: CardKindId
  readonly account_id: string
  readonly analysis_card_id: string | null
}

/**
 * **Which card a card may be drawn from** (0030, PLAN-1) — `planLinkRefusal`'s rule for the third link column, read
 * off `drawnFrom`. The DDL holds that only a PLAN carries one and that it points at a real card; what it cannot see
 * is that card's **kind** and its **account**. The repository asks before a write, and the backup validator before a
 * restore.
 */
export function drawnLinkRefusal(card: DrawnCard, target: LinkTarget | null): string | null {
  const linkedId = card.analysis_card_id
  if (linkedId === null) return null

  const definition = getCardKind(card.kind)
  const label = definition.label.toLowerCase()
  const source = definition.drawnFrom
  if (source === null) return `a ${label} is not drawn from another card`

  const sourceLabel = getCardKind(source).label.toLowerCase()
  if (linkedId === card.id) return `a ${label} cannot be drawn from itself`
  if (target === null) return `the ${sourceLabel} this ${label} was drawn from (${linkedId}) does not exist`
  if (target.kind !== source) {
    return `a ${label} can only be drawn from an ${sourceLabel}, and ${linkedId} is a ${getCardKind(target.kind).label.toLowerCase()}`
  }
  if (target.account_id !== card.account_id) return `the ${sourceLabel} ${linkedId} belongs to a different account`

  return null
}

/** Just enough of a card to judge the card it says it is a moment of. */
export interface LiveOfCard {
  readonly id: string
  readonly kind: CardKindId
  readonly account_id: string
  readonly live_of_card_id: string | null
}

/**
 * **Which card a card may be a moment of** (0057, LIVE-1) — the fourth link column, read off `liveOf`: a #live is of a
 * #trade of its own account. The DDL holds that only a #live carries one, always, and that it names a real card; what
 * it cannot see is that card's kind and account. The writer takes it from the trade being edited (`live-cards.ts`), so
 * the caller that can be wrong is a backup — the validator asks before a restore.
 */
export function liveLinkRefusal(card: LiveOfCard, target: LinkTarget | null): string | null {
  const linkedId = card.live_of_card_id
  if (linkedId === null) return null

  const definition = getCardKind(card.kind)
  const label = definition.label.toLowerCase()
  const source = definition.liveOf
  if (source === null) return `a ${label} is not a moment of another card`

  const sourceLabel = getCardKind(source).label.toLowerCase()
  if (linkedId === card.id) return `a ${label} cannot be a moment of itself`
  if (target === null) return `the ${sourceLabel} this ${label} is a moment of (${linkedId}) does not exist`
  if (target.kind !== source) {
    return `a ${label} can only be a moment of a ${sourceLabel}, and ${linkedId} is a ${getCardKind(target.kind).label.toLowerCase()}`
  }
  if (target.account_id !== card.account_id) return `the ${sourceLabel} ${linkedId} belongs to a different account`

  return null
}

/** **The cards a `kind` may be drawn from** — the candidates its `analysis_card_id` may point at; none for a kind that names none. */
export function drawnCandidates<T extends { readonly kind: CardKindId }>(cards: readonly T[], kind: CardKindId): T[] {
  const source = getCardKind(kind).drawnFrom
  return source === null ? [] : cards.filter((card) => card.kind === source)
}

/**
 * **The cards a `kind` may be recorded from** — the candidates its link may point at.
 *
 * It lives here, in the registry's own folder, for the reason the lint rule exists: comparing a card's
 * `kind` is legal **only** inside `shared/card-kinds/`, and a caller that needs the answer must ask rather
 * than compare. Day 21B's deal fill is the caller that made that concrete — it has to find the `#plan` a
 * deal's position was filled from, and writing `card.kind === 'PLAN'` in the client is exactly the defect
 * `no-kind-literals.test.ts` and the ESLint rule both caught in its first draft.
 *
 * `linkedFrom` is the same field `planLinkRefusal` enforces the link against, so the candidates offered
 * and the links permitted cannot disagree. A kind that is recorded from nothing has no candidates, which
 * is the honest answer rather than "all of them".
 */
export function linkCandidates<T extends { readonly kind: CardKindId }>(
  cards: readonly T[],
  kind: CardKindId,
): T[] {
  const source = getCardKind(kind).linkedFrom
  return source === null ? [] : cards.filter((card) => card.kind === source)
}

/**
 * **The cards of one kind** (day 23A-2) — the plain comparison, here because this folder is the only place it
 * is legal (rule 7, `no-kind-literals.test.ts`). The day sync asks it for "the live cards a `DEAL:` row would
 * be", with the kind read off the registry (`kindFilledFrom('DEAL', 'opening')`), so the engine names none.
 */
export function cardsOfKind<T extends { readonly kind: CardKindId }>(cards: readonly T[], kind: CardKindId): T[] {
  return cards.filter((card) => card.kind === kind)
}

/**
 * **Whether a card of this kind can be one of several either/or alternatives** (0030, PLAN-1) — a `#plan`, today: the
 * kinds that declare the group's column. Asked of the registry rather than compared outside it (rule 7), so the
 * scenario rules, the repository and the guard's reader name no kind.
 */
export function holdsScenario(kind: CardKindId): boolean {
  return Object.hasOwn(getCardKind(kind).schema.shape, 'scenario_group_id')
}

/** The kinds that can be alternatives — for a query's `kind IN (…)`, read off the registry like `BALANCE_KIND_IDS`. */
export const SCENARIO_KIND_IDS: readonly CardKindId[] = CARD_KIND_LIST.filter((one) => holdsScenario(one.id)).map((one) => one.id)

/**
 * **Whether a card of this kind can be closed** — withdrawn by him, or ended by the broker's order state (day 23B-5,
 * `plan_closures`, D-359). The kinds another kind is recorded from — the plans — and no other: a closure ends an
 * *open plan*, and "open" is already the question `listOpenPlans` answers for exactly these kinds (`linkedFrom`). Asked
 * of the registry rather than compared outside it (rule 7), so the closures repository and the backup validator name
 * no kind.
 */
export function isClosable(kind: CardKindId): boolean {
  return CARD_KIND_LIST.some((one) => one.linkedFrom === kind)
}
