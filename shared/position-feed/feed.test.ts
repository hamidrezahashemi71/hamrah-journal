import { describe, expect, it } from 'vitest'

import { makeCardOfKind } from '../../server/test-support/fixtures.ts'
import { CARD_KINDS } from '../card-kinds/index.ts'
import type { TimelineMove } from '../level-moves/timeline.ts'
import type { Card } from '../schemas/card.ts'
import { feedLines, positionFeed, type FeedEvent } from './feed.ts'

/**
 * **Today's position events, merged and ordered** (FIELD-1G, D-624). Red-proofs, each run against this file alone:
 * oldest first; #NN by the list's order instead of the fill time; a partial close said as a close; a move's time on the
 * broker's clock; a settling card of a trade not on the day given a line.
 *
 * The suite's gold long: 2.00 lots from 4394.12, stop when set 4389.41 (1R = 4.71), target 4403.54. His clock runs 30
 * minutes ahead of the broker's.
 */
const ACCOUNT = 'acc-feed'
const TICKET = 'POSITION:14178684'
const trade = (over: Partial<Card>): Card => makeCardOfKind(ACCOUNT, CARD_KINDS.TRADE, { day: '2026-10-18', symbol: 'XAUUSD', direction: 'LONG', ...over })
const gold = trade({
  id: 'gold', occurred_at: '2026-10-18T12:05:00+03:30', mt5_broker_time: '2026-10-18T11:35:00', mt5_position_ticket: TICKET, sort_index: 1,
  entry_price_scaled: 439_412, stop_price_scaled: 438_941, target_price_scaled: 440_354, volume_lots_hundredths: 200,
})
const close = (id: string, broker: string, local: string, closed: number, money: { profit_minor: number; loss_minor: number }): Card =>
  makeCardOfKind(ACCOUNT, CARD_KINDS.RESULT, {
    id, day: '2026-10-18', settles_card_id: 'gold', mt5_broker_time: `2026-10-18T${broker}`, occurred_at: `2026-10-18T${local}+03:30`,
    closed_volume_lots_hundredths: closed, exit_price_scaled: 440_000, exit_price_scale: 100, ...money,
  })
const move = (time: string, level: TimelineMove['level'], to: number): TimelineMove => ({ level, broker_time: `2026-10-18T${time}`, price_scale: 100, to_scaled: to })
const MOVES = [move('12:01:00', 'SL', 439_100), move('12:10:00', 'TP', 440_500), move('12:35:00', 'SL', 439_600), move('12:50:00', 'SL', 439_000)]
const handWritten = trade({ id: 'early', occurred_at: '2026-10-18T09:00:00+03:30', sort_index: 0 })
const feed = (cards: readonly Card[], moves: readonly TimelineMove[] = MOVES) =>
  positionFeed({ cards, levelMoves: { [TICKET]: moves }, priceScaleOf: (symbol) => (symbol === 'XAUUSD' ? 100 : null) })
const brief = (event: FeedEvent): string =>
  `${event.time} #${String(event.number)} ${event.type}${event.type === 'level' ? ` ${event.level} ${String(event.tone)} ${String(event.r_hundredths)}` : ''}${event.type === 'partial' ? ` ${String(event.before)}→${String(event.after)}` : ''}`

describe('positionFeed', () => {
  const DAY = [close('second', '13:00:00', '13:30:00', 100, { profit_minor: 0, loss_minor: 2_000 }), gold, handWritten, close('first', '12:20:00', '12:50:00', 100, { profit_minor: 5_000, loss_minor: 0 })]

  it('merges the fill, the stop and target moves and the closes, newest first, each at his own time', () => {
    expect(feed(DAY).map(brief)).toEqual([
      '13:30 #2 close',
      '13:20 #2 level SL widened -127',
      '13:05 #2 level SL locked 40',
      '12:50 #2 partial 200→100',
      '12:40 #2 level TP widened 31',
      '12:31 #2 level SL reduced -66',
      '12:05 #2 fill',
    ])
  })

  it('numbers a trade by its fill among the day’s #trade cards — a hand-written one too — and goes to each event’s own card', () => {
    const events = feed(DAY)
    expect(new Set(events.map((event) => event.number))).toEqual(new Set([2]))
    expect(events.map((event) => event.card_id)).toEqual(['second', 'gold', 'gold', 'first', 'gold', 'gold', 'gold'])
  })

  it('carries what each line prints: the fill’s side, lots and entry; a close’s exit and net money', () => {
    const events = feed(DAY)
    expect(events.at(-1)).toMatchObject({ type: 'fill', direction: 'LONG', volume: 200, price_scaled: 439_412, price_scale: 100 })
    expect(events[0]).toMatchObject({ type: 'close', exit: { price_scaled: 440_000, scale: 100 }, net_minor: -2_000 })
    expect(events[3]).toMatchObject({ type: 'partial', net_minor: 5_000 })
  })

  it('a close of the whole trade at once is a close', () => {
    expect(feed([gold, close('all', '12:20:00', '12:50:00', 200, { profit_minor: 1, loss_minor: 0 })], []).map((event) => event.type)).toEqual(['close', 'fill'])
  })

  // data-integrity-reviewer's NOTE 1 (D-628): an unknown volume claimed a close, and every later deal was a close too.
  it('a deal whose volume is not known is an exit — no close claimed — and the deals after it still count from what is held', () => {
    const unknown = { ...close('?', '12:20:00', '12:50:00', 100, { profit_minor: 1, loss_minor: 0 }), closed_volume_lots_hundredths: null }
    const later = close('later', '13:00:00', '13:30:00', 100, { profit_minor: 1, loss_minor: 0 })
    expect(feed([gold, unknown, later], []).map(brief)).toEqual(['13:30 #1 partial 200→100', '12:50 #1 exit', '12:05 #1 fill'])
    expect(feed([{ ...gold, volume_lots_hundredths: null }, later], []).map((event) => event.type)).toEqual(['exit', 'fill'])
  })

  it('at one broker second: the close above the move above the fill', () => {
    const same = feed([gold, close('c', '11:35:00', '12:05:00', 200, { profit_minor: 1, loss_minor: 0 })], [move('11:35:00', 'SL', 439_000)])
    expect(same.map((event) => event.type)).toEqual(['close', 'level', 'fill'])
  })

  it('has no line for a position whose #trade is not on the day — another day or the bin — nor for a hand-written trade', () => {
    expect(feed([close('orphan', '12:20:00', '12:50:00', 100, { profit_minor: 1, loss_minor: 0 }), handWritten])).toEqual([])
  })

  it('draws no move of an instrument the account does not define, and still its fill', () => {
    expect(feed([{ ...gold, symbol: 'NOPE' }]).map((event) => event.type)).toEqual(['fill'])
  })
})

describe('feedLines', () => {
  it('shows the newest 30 and folds the rest, oldest last', () => {
    const many = Array.from({ length: 35 }, (_, index) => ({ ...feed([gold], [])[0], key: String(index) }) as FeedEvent)
    const { shown, older } = feedLines(many)
    expect(shown).toHaveLength(30)
    expect(older.map((event) => event.key)).toEqual(['30', '31', '32', '33', '34'])
    expect(feedLines(many.slice(0, 3)).older).toEqual([])
  })
})
