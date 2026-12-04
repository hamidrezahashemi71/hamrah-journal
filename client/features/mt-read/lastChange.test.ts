import { describe, expect, it } from 'vitest'

import { makeCardOfKind } from '../../../server/test-support/fixtures.ts'
import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import type { FeedEvent } from '../../../shared/position-feed/feed.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { dayChangeOf, lastChangeOf, UNKNOWN_CHANGE } from './lastChange.ts'

/**
 * **The last thing that changed in MetaTrader today** (GUARD-BOX-1 C5; D-1143) — the newest of the feed's own events
 * (`positionFeed` orders them newest first; its tests pin the order), said as its time, the trade's #NN and what
 * happened; a press goes to the event's own card. Red-proofs, against this file alone: the oldest taken for the newest;
 * a close said as an exit; another account's cards read (the review's MINOR 2); an empty day said as «no change today».
 */
const base = { price_scale: 100, broker_time: '2026-12-04T13:52:00' } as const
const fill: FeedEvent = { ...base, type: 'fill', key: 'trade-1', card_id: 'trade-1', number: 1, time: '14:22', direction: 'LONG', volume: 100, price_scaled: 265_012 }
const partial: FeedEvent = { ...base, type: 'partial', key: 'res-1', card_id: 'res-1', number: 1, time: '14:40', before: 100, after: 50, exit: null, net_minor: 1_000 }
const close: FeedEvent = { ...base, type: 'close', key: 'res-2', card_id: 'res-2', number: 3, time: '15:01', exit: null, net_minor: -2_000 }
const exit: FeedEvent = { ...base, type: 'exit', key: 'res-3', card_id: 'res-3', number: 2, time: '15:02', exit: null, net_minor: 0 }
const level = (which: 'SL' | 'TP'): FeedEvent => ({ ...base, type: 'level', key: `t|${which}`, card_id: 'trade-2', number: 2, time: '15:10', level: which, price_scaled: 265_500, tone: null, r_hundredths: null })

describe('lastChangeOf', () => {
  it('is the newest event — the feed\'s first — its time, its trade\'s number and its own card', () => {
    expect(lastChangeOf([close, partial, fill])).toEqual({ time: '15:01', number: 3, what: 'closed', cardId: 'res-2' })
  })

  it('says each event in its own word: a fill, a partial close, a close, an exit that claims neither, a stop or a target moved', () => {
    expect(lastChangeOf([fill])?.what).toBe('fill')
    expect(lastChangeOf([partial])?.what).toBe('partial')
    expect(lastChangeOf([close])?.what).toBe('closed')
    expect(lastChangeOf([exit])?.what).toBe('exit')
    expect(lastChangeOf([level('SL')])).toEqual({ time: '15:10', number: 2, what: 'sl', cardId: 'trade-2' })
    expect(lastChangeOf([level('TP')])?.what).toBe('tp')
  })

  it('is nothing on a day with no event', () => {
    expect(lastChangeOf([])).toBeNull()
  })
})

describe('dayChangeOf — only his cards of this day, and nothing until one is in hand (the review\'s MINOR 2)', () => {
  const MINE = 'acct-mine'
  const DAY = '2026-12-04'
  const trade = (id: string, account: string, day: string = DAY): Card => makeCardOfKind(account, CARD_KINDS.TRADE, { id, day })
  // A feed that says each card it is handed filled, newest first: which cards reached it is what is pinned.
  const handed: string[][] = []
  const feed = (cards: readonly Card[]): FeedEvent[] => {
    handed.push(cards.map((card) => card.id))
    return cards.map((card, index) => ({ ...fill, key: card.id, card_id: card.id, number: index + 1 }))
  }

  it('reads his own cards of the day alone — another account\'s still in hand is never named', () => {
    handed.length = 0
    const change = dayChangeOf([trade('theirs', 'acct-other'), trade('his', MINE), trade('yesterday', MINE, '2026-12-03')], MINE, DAY, feed)
    expect(handed).toEqual([['his']])
    expect(change).toEqual({ known: true, last: { time: '14:22', number: 1, what: 'fill', cardId: 'his' } })
  })

  it('says nothing — not «no change today» — while no card of his on this day is in hand: another account\'s day, another day, none read', () => {
    expect(dayChangeOf([trade('theirs', 'acct-other')], MINE, DAY, feed)).toEqual(UNKNOWN_CHANGE)
    expect(dayChangeOf([trade('yesterday', MINE, '2026-12-03')], MINE, DAY, feed)).toEqual(UNKNOWN_CHANGE)
    expect(dayChangeOf([], MINE, DAY, feed)).toEqual(UNKNOWN_CHANGE)
    expect(dayChangeOf([trade('his', MINE)], MINE, null, feed)).toEqual(UNKNOWN_CHANGE)
  })

  it('with a card of his in hand and no event, says «no change today»', () => {
    expect(dayChangeOf([trade('his', MINE)], MINE, DAY, () => [])).toEqual({ known: true, last: null })
  })
})
