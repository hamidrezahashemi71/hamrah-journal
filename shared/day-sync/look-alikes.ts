import { netMinor } from '../money.ts'
import type { Card } from '../schemas/card.ts'
import type { RemovedTicket } from '../schemas/deleted-ticket.ts'
import type { DeletedHolder, HandWrittenTwin } from './proposal.ts'

/**
 * **The cards in the journal a sync row may already be** (day 23A-2, 23B-1): one he typed (a twin), one he typed
 * that the deal was taken from (a plan twin, D-326), one he deleted that held the ticket (D-324). Pure. Each only
 * changes what the preview says and defaults to — none of them is ever linked or written without his choice.
 */

/**
 * A hand-written `#trade` this close to a deal may already be it (§4's "time within N minutes"). Fifteen, measured:
 * his own 2026-10-06 pair is the 0.15-lot deal at 15:16:13 and the `#trade` he typed at 15:22 — 5 min 47 s. A twin
 * only unticks a row, so a wider window costs him a tick, never a card.
 */
const TWIN_WINDOW_MS = 15 * 60 * 1000

export const twinFacts = (card: Card): HandWrittenTwin => ({ card_id: card.id, occurred_at: card.occurred_at, updated_at: card.updated_at })

/**
 * **The card he deleted — or deleted and then destroyed — that held this row's ticket** (D-324, 0022) — on a plan its order or its position, on a trade
 * its deal. The latest deleted when there are several, ties on the id, so the proposal is deterministic.
 * `deleted_at` is in the fingerprint: a restore between preview and confirm changes what was shown.
 */
export function deletedHolding(deleted: readonly RemovedTicket[], tickets: readonly string[]): DeletedHolder | null {
  const holders = deleted
    .filter((card) => card.mt5_ticket !== null && card.deleted_at !== null && tickets.includes(card.mt5_ticket))
    .sort((a, b) => (b.deleted_at ?? '').localeCompare(a.deleted_at ?? '') || a.id.localeCompare(b.id))
  const [latest] = holders
  if (latest === undefined) return null
  // Said only of a card that is gone for good: it can be written again, and never restored (0022).
  return { card_id: latest.id, deleted_at: latest.deleted_at ?? '', ...(latest.destroyed === true ? { destroyed: true as const } : {}) }
}

/**
 * **A card he wrote by hand that may already be this row** (§4): of the row's own kind, holding no ticket, same
 * symbol, side and volume, within fifteen minutes. Asked for `#trade` rows and `#plan` rows alike — his own
 * 2026-10-06 example is a typed PLAN beside a typed TRADE (`data-integrity-reviewer` found plans unasked,
 * 23A-2). It is NAMED and the row left on skip; he may link it, which fills only its blanks (D-311, D-323).
 */
export function twinOf(
  seed: Pick<Card, 'symbol' | 'direction' | 'volume_lots_hundredths'>,
  occurredAt: string,
  handWritten: readonly Card[],
): Card | null {
  const at = Date.parse(occurredAt)
  const twin = handWritten.find(
    (card) =>
      card.symbol === seed.symbol &&
      card.direction === seed.direction &&
      card.volume_lots_hundredths === seed.volume_lots_hundredths &&
      Math.abs(Date.parse(card.occurred_at) - at) <= TWIN_WINDOW_MS,
  )
  return twin ?? null
}


/**
 * **A `#result` he typed that may already be this closing deal** (23B-1d) — on the tab's day, holding no ticket, and
 * either **the same net** or within the same fifteen minutes. A typed result has no symbol, side or volume, so the
 * deal's own two facts are all there is to match on. The same net is preferred over the time, and **a net of zero
 * never matches by money alone** — a flat close is too common a figure to say "this is that deal".
 *
 * The caller passes only the typed results not yet claimed by an earlier deal, so **one typed result unticks one row**
 * (`data-integrity-reviewer`, 23B-1d): otherwise a single card could mute every deal of its amount, and their money
 * would be missing from the confirm unless he noticed.
 *
 * Safe because it **only unticks**: a second result beside his own would count that money twice; a wrong untick
 * costs him a tick. There is no link — a result's twin has no link fill (D-310 cut it).
 */
export function resultTwinOf(netMinorOfDeal: number, occurredAt: string, handWritten: readonly Card[]): Card | null {
  const at = Date.parse(occurredAt)
  const byNet = netMinorOfDeal === 0 ? undefined : handWritten.find((card) => netMinor(card) === netMinorOfDeal)
  const byTime = handWritten.find((card) => Math.abs(Date.parse(card.occurred_at) - at) <= TWIN_WINDOW_MS)
  return byNet ?? byTime ?? null
}
