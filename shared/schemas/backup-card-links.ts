import { liveLinkRefusal, planLinkRefusal, settlesLinkRefusal } from '../card-kinds/link.ts'
import type { Card } from './card.ts'
import type { CardRevision } from './card-revision.ts'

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
 * - **A #live's trade and the revision it was born from, and what each card is drawn under** (0057, LIVE-1): the #live
 *   of a #trade of its account; the revision, when the file holds it, one of that trade's — one it lacks goes back
 *   NULL (D-605); the card drawn under, one of the file's, of the same account, on no loop. A restore writes the two
 *   that may point ahead in a second pass (`putBackNesting`), so this is what stands between a damaged file and them.
 */
export function cardLinkIssues(cards: readonly Card[], revisions: readonly Pick<CardRevision, 'id' | 'card_id'>[] = []): Issue[] {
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
  return [...issues, ...nestingIssues(cards, cardsById, new Map(revisions.map((revision) => [revision.id, revision.card_id])))]
}

function nestingIssues(cards: readonly Card[], cardsById: ReadonlyMap<string, Card>, revisionCards: ReadonlyMap<number, string>): Issue[] {
  const issues: Issue[] = []
  const damaged = (index: number, column: string, card: Card, why: string): void => {
    issues.push({ path: ['cards', index, column], message: `card ${card.id}: ${why} — this backup is damaged` })
  }
  cards.forEach((card, index) => {
    if (card.live_of_card_id !== null) {
      const refusal = liveLinkRefusal(card, cardsById.get(card.live_of_card_id) ?? null)
      if (refusal !== null) damaged(index, 'live_of_card_id', card, refusal)
    }
    const born = card.live_revision_id === null ? undefined : revisionCards.get(card.live_revision_id)
    if (born !== undefined && born !== card.live_of_card_id) damaged(index, 'live_revision_id', card, `revision ${String(card.live_revision_id)} is another card's`)
    if (card.attached_to_card_id === null) return
    const parent = cardsById.get(card.attached_to_card_id)
    if (parent === undefined) damaged(index, 'attached_to_card_id', card, `the card it is drawn under (${card.attached_to_card_id}) is not in this backup`)
    else if (parent.account_id !== card.account_id) damaged(index, 'attached_to_card_id', card, `the card it is drawn under belongs to a different account`)
    else if (loops(card, cardsById)) damaged(index, 'attached_to_card_id', card, 'the cards it is drawn under lead back to it')
  })
  return issues
}

/** Whether following `attached_to_card_id` up from this card comes back to it. */
function loops(card: Card, cardsById: ReadonlyMap<string, Card>): boolean {
  const seen = new Set([card.id])
  for (let up = card.attached_to_card_id; up !== null; up = cardsById.get(up)?.attached_to_card_id ?? null) {
    if (seen.has(up)) return up === card.id
    seen.add(up)
  }
  return false
}
