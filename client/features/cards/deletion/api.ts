import type { Card } from '../../../../shared/schemas/card.ts'
import { api } from '../../../app/rpc.ts'
import { unwrap } from '../../../app/useResource.ts'
import { announceDayChanged, announced } from '../../../app/dayChanged.ts'

/** Taking a deleted card back, and finding the ones a day holds (14e, D-218). Deleting stays in `cards/api.ts`. */

/** What "delete all" for a day would mark and cost — read when its confirmation opens (UX-1 item 2, rule 6). */
export interface DayDeletionCounts {
  ids: string[]
  images: number
  /** Cards on other days (or deleted) linked to one of these — each loses that link when they are destroyed. */
  linked_elsewhere: number
  /** #live cards of its trades filed on other days — destroyed with their trade when these are (LIVE-1, rule 6). */
  live_elsewhere: number
}

export async function readDayDeletionCounts(accountId: string, day: string, signal: AbortSignal): Promise<DayDeletionCounts> {
  return unwrap<DayDeletionCounts>(
    await api.api.accounts[':id'].days[':day']['delete-counts'].$get({ param: { id: accountId, day } }, { init: { signal } }),
  )
}

/**
 * "Delete all" for one account's day (UX-1 item 2, D-363): exactly the cards the confirmation counted, marked and
 * answered — or `changed` when the day no longer holds exactly those, and nothing was marked.
 */
export async function deleteDayCards(accountId: string, day: string, ids: readonly string[]): Promise<{ marked: Card[] } | { changed: true }> {
  const response = await api.api.accounts[':id'].days[':day'].cards.$delete({ param: { id: accountId, day }, json: { ids: [...ids] } })
  if (response.status === 409) return { changed: true }
  announceDayChanged()
  return { marked: await unwrap<Card[]>(response) }
}

/** A card taken back — and whether its «سنجاق» could not come with it, two other cards of its day being tacked since (DAY-PIN-1). */
export async function restoreCard(id: string): Promise<{ card: Card; tack_dropped: boolean }> {
  return announced(unwrap<{ card: Card; tack_dropped: boolean }>(await api.api.cards[':id'].restore.$post({ param: { id } })))
}

/** What destroying a deleted card takes with it — read when its confirmation opens (14g, D-224). */
export interface PermanentLoss {
  images: number
  /** Cards recorded from this one, live and deleted — each loses its link for good. */
  linked: { live: number; deleted: number }
  /** Cards that settle this one — a trade's results (23B-1d) — live and deleted. Each keeps its money, loses its link. */
  settled: { live: number; deleted: number }
  /** Its reminders (0035, FIELD-1C), done ones too: they go with it. */
  reminders: number
  /** Its #live cards (0057, LIVE-1), in every state: a trade's moments go with it. */
  moments: number
  /** How many kept backups still hold it, of how many kept, and when the oldest of them was taken. */
  backups: { holding: number; kept: number; oldest: string | null }
}

export async function readPermanentLoss(id: string, signal: AbortSignal): Promise<PermanentLoss> {
  return unwrap<PermanentLoss>(
    await api.api.cards[':id']['permanent-counts'].$get({ param: { id } }, { init: { signal } }),
  )
}

/**
 * What destroying a **selection** takes with it (day 17 §3) — the same per-card endpoint, asked once per card and
 * added up here. No new route: the numbers are the server's, and the sum is a question about the screen's selection.
 * `backups.holding` is the **largest** of them, not a total: a backup holding three of the selected cards is one
 * backup, and summing would say seven backups hold them when there are only three. It is therefore a **lower
 * bound** — two cards held by two different single backups read as 1 — and the sentence for a selection says "at
 * least" for exactly that reason (`data-integrity-reviewer`, day 17). The true union needs backup ids, which the
 * per-card endpoint does not return, and inventing a bigger number would be worse than a stated floor.
 */
export async function readPermanentLossOf(ids: readonly string[], signal: AbortSignal): Promise<PermanentLoss> {
  const losses = await Promise.all(ids.map((id) => readPermanentLoss(id, signal)))
  return losses.reduce<PermanentLoss>(
    (total, loss) => ({
      images: total.images + loss.images,
      linked: { live: total.linked.live + loss.linked.live, deleted: total.linked.deleted + loss.linked.deleted },
      settled: { live: total.settled.live + loss.settled.live, deleted: total.settled.deleted + loss.settled.deleted },
      reminders: total.reminders + loss.reminders,
      moments: total.moments + loss.moments,
      backups: {
        holding: Math.max(total.backups.holding, loss.backups.holding),
        kept: Math.max(total.backups.kept, loss.backups.kept),
        oldest: oldestOf(total.backups.oldest, loss.backups.oldest),
      },
    }),
    { images: 0, linked: { live: 0, deleted: 0 }, settled: { live: 0, deleted: 0 }, reminders: 0, moments: 0, backups: { holding: 0, kept: 0, oldest: null } },
  )
}

/** ISO-8601 with offset compares correctly only as instants (D-026), never as text. */
function oldestOf(left: string | null, right: string | null): string | null {
  if (left === null) return right
  if (right === null) return left
  return Date.parse(left) <= Date.parse(right) ? left : right
}

export async function deleteCardPermanently(id: string): Promise<{ images: number }> {
  return announced(unwrap<{ images: number }>(await api.api.cards[':id'].permanent.$delete({ param: { id } })))
}

export async function readDeletedCards(accountId: string, day: string, signal: AbortSignal): Promise<Card[]> {
  return unwrap<Card[]>(
    await api.api.accounts[':id'].days[':day'].deleted.$get({ param: { id: accountId, day } }, { init: { signal } }),
  )
}
