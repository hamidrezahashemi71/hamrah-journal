import { describe, expect, it } from 'vitest'

import { makeResultCard, makeTradeCard } from '../../server/test-support/fixtures.ts'
import type { Card } from '../schemas/card.ts'
import type { MoodRow } from '../trade-stamps/broker-wall.ts'
import { closingResults, moodAfter } from './closing.ts'

/**
 * HOUG-1's closing result (the owner's rulings of 2026-11-19): the close at which a position MetaTrader holds is closed
 * whole — the last part of a split close included, which «حالت الان؟» never asked until now.
 */
const ACCOUNT = 'account-a'
const trade = (id: string, volume: number | null, overrides: Partial<Card> = {}): Card =>
  makeTradeCard(ACCOUNT, { id, mt5_ticket: `DEAL:${id}`, volume_lots_hundredths: volume, ...overrides })
const close = (id: string, settles: string, at: string, volume: number | null): Card =>
  makeResultCard(ACCOUNT, { id, settles_card_id: settles, occurred_at: at, closed_volume_lots_hundredths: volume })
const closing = (trades: Card[], settling: Card[]): Record<string, string> => Object.fromEntries(closingResults(trades, settling))

describe('the closing result of a position', () => {
  it('is the one close of a trade closed whole', () => {
    expect(closing([trade('t1', 100)], [close('r1', 't1', '2026-11-19T10:00:00+03:30', 100)])).toEqual({ r1: 't1' })
  })

  it('is the second of two parts — 1.65 of 3.30, then the rest', () => {
    const parts = [close('r1', 't1', '2026-11-19T10:00:00+03:30', 165), close('r2', 't1', '2026-11-19T10:20:00+03:30', 165)]
    expect(closing([trade('t1', 330)], parts)).toEqual({ r2: 't1' })
  })

  it('is the third of three parts, and none before it', () => {
    const parts = [
      close('r1', 't1', '2026-11-19T10:00:00+03:30', 100), close('r2', 't1', '2026-11-19T10:10:00+03:30', 100),
      close('r3', 't1', '2026-11-19T10:20:00+03:30', 130),
    ]
    expect(closing([trade('t1', 330)], parts)).toEqual({ r3: 't1' })
  })

  it('names the half that opened the pyramid as the first of a two-target plan’s, whatever their ids (D-1241)', () => {
    const halves = [trade('t1', 50, { mt5_ticket: 'DEAL:12', pyramid_id: 'DEAL:11', leg_index: 1 }), trade('t2', 50, { mt5_ticket: 'DEAL:11', pyramid_id: 'DEAL:11', leg_index: 1 })]
    expect(closing(halves, [close('r1', 't2', '2026-11-19T10:00:00+03:30', 50), close('r2', 't1', '2026-11-19T10:20:00+03:30', 50)])).toEqual({ r2: 't2' })
  })

  it('is a close that does not say its volume — it closes the position as far as this knows', () => {
    const parts = [close('r1', 't1', '2026-11-19T10:00:00+03:30', 165), close('r2', 't1', '2026-11-19T10:20:00+03:30', null)]
    expect(closing([trade('t1', 330)], parts)).toEqual({ r2: 't1' })
  })

  it('is the first close of a trade whose own volume is not known', () => {
    const parts = [close('r1', 't1', '2026-11-19T10:00:00+03:30', 165), close('r2', 't1', '2026-11-19T10:20:00+03:30', 165)]
    expect(closing([trade('t1', null)], parts)).toEqual({ r1: 't1' })
  })

  it('is none for a trade he typed — MetaTrader holds nothing that could close it', () => {
    expect(closing([trade('t1', 100, { mt5_ticket: null, mt5_position_ticket: null })], [close('r1', 't1', '2026-11-19T10:00:00+03:30', 100)])).toEqual({})
  })

  it('is none while the closes fall short of the volume — the position is still open', () => {
    expect(closing([trade('t1', 330)], [close('r1', 't1', '2026-11-19T10:00:00+03:30', 165)])).toEqual({})
  })

  it('sums a pyramid’s legs, and names leg 1 — closes on leg 1 (netting) or on each leg (hedging)', () => {
    const leg1 = trade('t1', 100, { pyramid_id: 'DEAL:t1', leg_index: 1 })
    const leg2 = trade('t2', 50, { pyramid_id: 'DEAL:t1', leg_index: 2 })
    const netting = [close('r1', 't1', '2026-11-19T10:00:00+03:30', 100), close('r2', 't1', '2026-11-19T10:30:00+03:30', 50)]
    expect(closing([leg2, leg1], netting)).toEqual({ r2: 't1' })
    const hedging = [close('r1', 't2', '2026-11-19T10:00:00+03:30', 50), close('r2', 't1', '2026-11-19T10:30:00+03:30', 100)]
    expect(closing([leg1, leg2], hedging)).toEqual({ r2: 't1' })
    // Leg 1 alone closed: the add still runs, so nothing is closed yet.
    expect(closing([leg1, leg2], [close('r1', 't1', '2026-11-19T10:00:00+03:30', 100)])).toEqual({})
  })

  it('orders the closes by instant, not by spelling — offsets differ', () => {
    // 07:00+00:00 is 10:30 his time, AFTER 10:20+03:30; as strings it would sort first.
    const parts = [close('rLate', 't1', '2026-11-19T07:00:00+00:00', 165), close('rEarly', 't1', '2026-11-19T10:20:00+03:30', 165)]
    expect(closing([trade('t1', 330)], parts)).toEqual({ rLate: 't1' })
  })
})

describe('his answer to «حالت الان؟» at a result', () => {
  const result = makeResultCard(ACCOUNT, { id: 'r1', day: '2026-11-19', occurred_at: '2026-11-19T10:00:00+03:30' })
  const mood = (at: string, value: MoodRow['mood'], overrides: Partial<MoodRow> = {}): MoodRow =>
    ({ account_id: ACCOUNT, broker_day: '2026-11-19', at, mood: value, ...overrides })

  it('is the first mood at or after the close, compared as instants', () => {
    const rows = [mood('2026-11-19T06:00:00.000Z', 'CALM'), mood('2026-11-19T06:40:00.000Z', 'TIRED'), mood('2026-11-19T06:31:00.000Z', 'ANGRY')]
    expect(moodAfter(rows, result)?.mood).toBe('ANGRY')
  })

  it('counts a mood at the very instant of the close, and none before it', () => {
    expect(moodAfter([mood('2026-11-19T06:30:00.000Z', 'CALM')], result)?.mood).toBe('CALM')
    expect(moodAfter([mood('2026-11-19T06:29:59.000Z', 'CALM')], result)).toBeNull()
  })

  it('reads only the result’s own tab and account', () => {
    const rows = [mood('2026-11-19T07:00:00.000Z', 'CALM', { broker_day: '2026-11-20' }), mood('2026-11-19T07:00:00.000Z', 'CALM', { account_id: 'other' })]
    expect(moodAfter(rows, result)).toBeNull()
  })
})
