import { planLinkRefusal, settlesLinkRefusal } from '../card-kinds/link.ts'
import type { Card } from './card.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **The links between a backup's cards, judged by the repository's own rules** — moved out of `backup.ts` whole when
 * 0048's lists took that file past its ceiling (AI-1A).
 *
 * - **The link from a trade to its plan** (D-091), added on 11c′ with the link itself. Without it a hand-damaged file
 *   whose trade points at a missing plan, a note, or another account's plan would be refused at step 4 — after the
 *   files were copied — as a raw constraint string, or as a `CardLinkRefused` mid-transaction. Same *when* argument
 *   as `BackupSchema`'s references.
 * - **The link from a result to the trade it settles** (0014), by the repository's rule for it, for the same reason.
 */
export function cardLinkIssues(cards: readonly Card[]): Issue[] {
  const issues: Issue[] = []
  const cardsById = new Map(cards.map((card) => [card.id, card]))
  cards.forEach((card, index) => {
    if (card.from_plan_card_id === null) return
    const refusal = planLinkRefusal(card, cardsById.get(card.from_plan_card_id) ?? null)
    if (refusal !== null) issues.push({ path: ['cards', index, 'from_plan_card_id'], message: `card ${card.id}: ${refusal} — this backup is damaged` })
  })
  cards.forEach((card, index) => {
    if (card.settles_card_id === null) return
    const refusal = settlesLinkRefusal(card, cardsById.get(card.settles_card_id) ?? null)
    if (refusal !== null) issues.push({ path: ['cards', index, 'settles_card_id'], message: `card ${card.id}: ${refusal} — this backup is damaged` })
  })
  return issues
}
