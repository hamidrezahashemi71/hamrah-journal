import type { FeedEvent } from '../../../shared/position-feed/feed.ts'
import type { Card } from '../../../shared/schemas/card.ts'

/**
 * **The last thing that changed in MetaTrader today** (GUARD-BOX-1 C5, item 8; D-1143) — pure: the newest of today's
 * position events, from the feed's own source (`positionFeed`, newest first): a fill, a partial close, a close, an exit
 * whose volume is not known, a stop or a target moved. "Read a second ago" and "nothing changed since 14:22" are the two
 * facts he asked for. Orders the executor placed or removed are on their plan cards, not here (its tooltip says so).
 * No money: the line names the time, the trade's #NN and what happened.
 */
export type ChangeWhat = 'fill' | 'partial' | 'closed' | 'exit' | 'sl' | 'tp'

export interface LastChange {
  /** His clock, `HH:MM` — the feed's own. */
  readonly time: string
  /** The trade's #NN among the day's trades. */
  readonly number: number
  readonly what: ChangeWhat
  /** Where a press goes: the event's own card, as the feed's line. */
  readonly cardId: string
}

const WHAT: Readonly<Record<Exclude<FeedEvent['type'], 'level'>, ChangeWhat>> = { fill: 'fill', partial: 'partial', close: 'closed', exit: 'exit' }

export function lastChangeOf(events: readonly FeedEvent[]): LastChange | null {
  const newest = events[0]
  if (newest === undefined) return null
  const what = newest.type === 'level' ? (newest.level === 'SL' ? 'sl' : 'tp') : WHAT[newest.type]
  return { time: newest.time, number: newest.number, what, cardId: newest.card_id }
}

/**
 * **What the last-change line may say** (data-integrity-reviewer's MINOR 2 on C5): nothing at all until the day read in
 * hand is known to be this account's on this day — the page keeps a read across a change of account or day while the new
 * one loads, and keeps it when that one fails — then the newest event of his own cards, or «no change today».
 */
export type DayChange = { readonly known: false } | { readonly known: true; readonly last: LastChange | null }

export const UNKNOWN_CHANGE: DayChange = { known: false }

/**
 * Only this account's cards of this day are read. Known once one of them is in hand: the day read carries no account of
 * its own, so an empty list cannot be told from another account's empty day, or from one not yet read — said as nothing,
 * never as «no change today». `feed` is the position feed over his cards (`positionFeed`, newest first).
 */
export function dayChangeOf(cards: readonly Card[], accountId: string, day: string | null, feed: (mine: readonly Card[]) => readonly FeedEvent[]): DayChange {
  const mine = cards.filter((card) => card.account_id === accountId && card.day === day)
  return mine.length === 0 ? UNKNOWN_CHANGE : { known: true, last: lastChangeOf(feed(mine)) }
}
