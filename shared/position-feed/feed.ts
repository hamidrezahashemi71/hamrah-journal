import { getCardKind } from '../card-kinds/index.ts'
import { stepTone, stepR, type StepTone } from '../level-moves/tone.ts'
import { levelTimeline, type LevelMovesByPosition } from '../level-moves/timeline.ts'
import { netMinor } from '../money.ts'
import type { Card } from '../schemas/card.ts'
import type { LevelKind } from '../schemas/level-move.ts'

/**
 * **Today's MetaTrader position events, one list** (FIELD-1G, D-624) — for the feed box beside the day. Pure: the day
 * read's cards and stored moves in, the lines out; nothing is read, stored or timed here.
 *
 * - **A fill** is a `#trade` card with a position ticket (only the sync and the guard write one); **a partial close or
 *   a close** is a card that settles one of those trades — partial while the trade still holds volume after it, the
 *   volume before and after said, which is how a position's volume changes on his hedging account (an add is a new
 *   position). Both are read off the registry's data, never a kind's name. With its volume or the trade's unknown it
 *   is **an exit**, which claims neither (`data-integrity-reviewer`, D-628).
 * - **His time for a move** follows the trade's own: the shift is its two clocks' difference, so a time he corrected
 *   on the card moves its moves with it — the feed stays one clock with itself (D-628).
 * - **A stop or target move** is each step `levelTimeline` gives the trade's position, toned by `stepTone` — the
 *   card's history line's own rule, so the two never disagree. The initial value and a «ثبت نشده» step carry no time
 *   and are no event.
 * - **Only the day's cards' positions** (owner's answers 4 and 5): a position whose `#trade` is on another day, or in
 *   the bin, has no line here.
 * - **Ordered by the broker's clock**, which every source carries — newest first; at one second a fill, then the
 *   moves, then the closes. The time shown is his: a card's own, and a move's the broker's clock moved by the
 *   difference its trade's two clocks show.
 * - **#NN** is the trade's place among the day's `#trade` cards by fill time, from 1 (owner's answer 1).
 */
export type FeedEvent =
  | (FeedBase & { readonly type: 'fill'; readonly direction: Card['direction']; readonly volume: number | null; readonly price_scaled: number | null })
  | (FeedBase & { readonly type: 'partial'; readonly before: number; readonly after: number; readonly exit: ExitPrice | null; readonly net_minor: number })
  | (FeedBase & { readonly type: 'close'; readonly exit: ExitPrice | null; readonly net_minor: number })
  /** A closing deal whose volume — or its trade's — is not known: neither a partial nor a close is claimed. */
  | (FeedBase & { readonly type: 'exit'; readonly exit: ExitPrice | null; readonly net_minor: number })
  | (FeedBase & { readonly type: 'level'; readonly level: LevelKind; readonly price_scaled: number | null; readonly tone: StepTone | null; readonly r_hundredths: number | null })

interface FeedBase {
  /** Unique in the list: the card's id, or the position's ticket with the move's time and level. */
  readonly key: string
  /** The card a press goes to: the event's own — the `#trade` for its fill and moves, the closing card for a close. */
  readonly card_id: string
  /** The trade's #NN. */
  readonly number: number
  /** His clock, `HH:MM`. */
  readonly time: string
  /** The broker's wall clock, `YYYY-MM-DDTHH:MM:SS` — the order. */
  readonly broker_time: string
  /** The instrument's price scale, for the prices of a fill and a move. */
  readonly price_scale: number | null
}

export interface ExitPrice {
  readonly price_scaled: number
  readonly scale: number
}

export const FEED_LIMIT = 30

const ORDER_AT_ONE_SECOND: Readonly<Record<FeedEvent['type'], number>> = { fill: 0, level: 1, partial: 2, close: 2, exit: 2 }

/** A wall clock's minutes since the epoch, as written — no offset applied. */
const wallMinutes = (stamp: string): number => Math.floor(Date.parse(`${stamp.slice(0, 16)}:00Z`) / 60_000)
const hhmm = (minutes: number): string => {
  const inDay = ((minutes % 1440) + 1440) % 1440
  return `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}`
}
/** A `#trade`, by the registry's own word for it: the kind an opening deal fills — never by its name. */
const isTrade = (card: Card): boolean =>
  getCardKind(card.kind).filledFromTerminal.some((source) => source.namespace === 'DEAL' && source.side === 'opening')
const byFillTime = (a: Card, b: Card): number => Date.parse(a.occurred_at) - Date.parse(b.occurred_at) || a.sort_index - b.sort_index

export function positionFeed(input: {
  readonly cards: readonly Card[]
  readonly levelMoves: LevelMovesByPosition
  /** The instrument's price scale for a symbol, or null when the account defines none. */
  readonly priceScaleOf: (symbol: string | null) => number | null
}): FeedEvent[] {
  const trades = input.cards.filter(isTrade).sort(byFillTime)
  const events: FeedEvent[] = []

  for (const [index, trade] of trades.entries()) {
    const ticket = trade.mt5_position_ticket
    // A position ticket and its broker clock are written together, by the sync or the guard: a card without them is his own.
    if (ticket === null || trade.mt5_broker_time === null) continue
    const number = index + 1
    const price_scale = input.priceScaleOf(trade.symbol)
    const shift = wallMinutes(trade.occurred_at) - wallMinutes(trade.mt5_broker_time)
    const base = { number, price_scale }
    events.push({
      ...base, type: 'fill', key: trade.id, card_id: trade.id, time: hhmm(wallMinutes(trade.occurred_at)), broker_time: trade.mt5_broker_time,
      direction: trade.direction, volume: trade.volume_lots_hundredths, price_scaled: trade.entry_price_scaled,
    })

    if (price_scale !== null) {
      for (const level of ['SL', 'TP'] as const) {
        const steps = levelTimeline({ trade, priceScale: price_scale, moves: input.levelMoves[ticket] ?? [], level })
        steps.forEach((step, place) => {
          if (step.broker_time === null) return
          const tone = stepTone(step, steps[place - 1], level)
          events.push({
            ...base, type: 'level', key: `${ticket}|${level}|${step.broker_time}|${String(place)}`, card_id: trade.id,
            time: hhmm(wallMinutes(step.broker_time) + shift), broker_time: step.broker_time,
            level, price_scaled: step.price_scaled, tone, r_hundredths: stepR(step, tone),
          })
        })
      }
    }

    let held = trade.volume_lots_hundredths
    const closes = input.cards.flatMap((card) => (card.settles_card_id === trade.id && card.mt5_broker_time !== null ? [{ card, broker_time: card.mt5_broker_time }] : []))
    for (const { card: close, broker_time } of closes.sort((a, b) => a.broker_time.localeCompare(b.broker_time))) {
      const exit = close.exit_price_scaled === null || close.exit_price_scale === null ? null : { price_scaled: close.exit_price_scaled, scale: close.exit_price_scale }
      const common = { ...base, key: close.id, card_id: close.id, time: hhmm(wallMinutes(close.occurred_at)), broker_time, exit, net_minor: netMinor(close) }
      const closed = close.closed_volume_lots_hundredths
      if (held === null || closed === null) {
        // The volume is not read yet (0028) or the trade holds none: say the exit, claim nothing, and leave what is
        // held as it was — a close claimed here would make every later deal of the position a close too.
        events.push({ ...common, type: 'exit' })
      } else if (closed < held) {
        events.push({ ...common, type: 'partial', before: held, after: held - closed })
        held -= closed
      } else {
        events.push({ ...common, type: 'close' })
        held = 0
      }
    }
  }

  return events.sort((a, b) =>
    b.broker_time.localeCompare(a.broker_time) || ORDER_AT_ONE_SECOND[b.type] - ORDER_AT_ONE_SECOND[a.type] || b.key.localeCompare(a.key))
}

/** The newest `FEED_LIMIT` lines on show, and how many older ones are folded under «قدیمی‌تر (N)». */
export function feedLines(events: readonly FeedEvent[], limit = FEED_LIMIT): { readonly shown: readonly FeedEvent[]; readonly older: readonly FeedEvent[] } {
  return { shown: events.slice(0, limit), older: events.slice(limit) }
}
