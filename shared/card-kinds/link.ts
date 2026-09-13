import { getCardKind } from './index.ts'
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
