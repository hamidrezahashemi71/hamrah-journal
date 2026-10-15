import { describe, expect, it } from 'vitest'

import { stopWidenings } from '../live-guard/stop-widenings.ts'
import { DAY_START, deal, position } from '../live-guard/test-facts.ts'
import { recorderEvents } from '../stops/recorder-file.ts'
import { RECORDER_96938_20261015 } from './fixtures-96938.ts'
import { levelMoves } from './moves.ts'
import { levelTimeline } from './timeline.ts'

/**
 * **The moves a recorder's lines show** (STOP-HIST-1). Red-proofs, each run against this file alone: a TP read as an SL;
 * another login's line read; a symbol with no scale read anyway.
 */
const LOGIN = 96_938
const line = (seconds: number, sl: string, tp: string, more: { type?: 'POSITION' | 'STARTUP' | 'EXIT'; position?: number; account?: number; symbol?: string } = {}) => ({
  type: more.type ?? 'POSITION', broker_time_msc: (DAY_START + seconds) * 1000, account: more.account ?? LOGIN,
  position: more.position ?? 14_178_684, deal: 0, symbol: more.symbol ?? 'XAUUSD', sl, tp,
})
const gold3 = (symbol: string): number | null => (symbol === 'XAUUSD' ? 1000 : null)

describe('levelMoves', () => {
  it('reads his real file of 2026-10-15: the SL first seen at 12:10:01, then two target moves — and nothing at 12:31', () => {
    const moves = levelMoves({ events: recorderEvents(RECORDER_96938_20261015), login: LOGIN, scaleOf: gold3 })
    expect(moves).toEqual([
      { position_ticket: 'POSITION:14178684', broker_time: '2026-10-15T12:10:01', level: 'SL', price_scale: 1000, to_scaled: 4_148_284 },
      { position_ticket: 'POSITION:14178684', broker_time: '2026-10-15T12:10:01', level: 'TP', price_scale: 1000, to_scaled: 4_161_703 },
      { position_ticket: 'POSITION:14178684', broker_time: '2026-10-15T12:38:40', level: 'TP', price_scale: 1000, to_scaled: 4_159_859 },
      { position_ticket: 'POSITION:14178684', broker_time: '2026-10-15T12:43:32', level: 'TP', price_scale: 1000, to_scaled: 4_160_158 },
    ])
    expect(moves.some((move) => move.broker_time.startsWith('2026-10-15T12:31'))).toBe(false)
  })

  it('keeps one row per level that changed: SL only, TP only, both', () => {
    const moves = levelMoves({ events: [line(0, '4140.000', '0.00'), line(10, '4141.000', '0.00'), line(20, '4141.000', '4170.000'), line(30, '4142.000', '4171.000')], login: LOGIN, scaleOf: gold3 })
    expect(moves.map((move) => `${move.level}:${String(move.to_scaled)}`)).toEqual(['SL:4140000', 'TP:null', 'SL:4141000', 'TP:4170000', 'SL:4142000', 'TP:4171000'])
  })

  it('gives the same rows for the same lines read twice — what the table stores once', () => {
    const events = [line(0, '4140.000', '0.00'), line(10, '4141.000', '0.00')]
    expect(levelMoves({ events: [...events, ...events], login: LOGIN, scaleOf: gold3 })).toEqual(levelMoves({ events, login: LOGIN, scaleOf: gold3 }))
  })

  it('reads only this login’s POSITION lines, of symbols it can scale; skips a reading it cannot read and compares on', () => {
    const moves = levelMoves({
      events: [
        line(0, '4140.000', '0.00'), line(5, '4139.000', '0.00', { account: 1 }), line(6, '4139.000', '0.00', { type: 'STARTUP' }),
        line(7, '4139.000', '0.00', { type: 'EXIT' }), line(8, '1.10000', '0.00', { symbol: 'EURUSD' }),
        line(10, '4140.0005', '0.00'), line(20, '4140.000', '0.00'),
      ],
      login: LOGIN, scaleOf: gold3,
    })
    expect(moves.map((move) => move.broker_time.slice(11))).toEqual(['00:00:00', '00:00:00'])
  })

  it('reads a 2-digit and a 3-digit gold at their own scale', () => {
    const at = (scale: number) => levelMoves({ events: [line(0, '4148.28', '0.00')], login: LOGIN, scaleOf: () => scale })[0]?.to_scaled
    expect(at(100)).toBe(414_828)
    expect(at(1000)).toBe(4_148_280)
  })

  it('agrees with R16: its SL steps away from the entry are exactly the widenings stopWidenings finds', () => {
    const long = position({ ticket: 'POSITION:14178684', entry_scaled: 415_000, stop_scaled: 413_000 })
    const events = [line(100, '4140.00', '0.00'), line(200, '4135.00', '0.00'), line(300, '4145.00', '0.00'), line(400, '4130.00', '0.00')]
    const opening = deal({ entry: 'IN', position_id: 14_178_684, order: 700 })
    const r16 = stopWidenings({ login: LOGIN, positions: [long], events, dayStartUnix: DAY_START, deals: [opening], openingOrders: [{ order: 700, stop_scaled: 414_000, target_scaled: null }] })

    const steps = levelTimeline({
      trade: { direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: null, close_stop_scaled: null, close_target_scaled: null },
      priceScale: 100, moves: levelMoves({ events, login: LOGIN, scaleOf: () => 100 }), level: 'SL',
    })
    const widened = steps.filter((step) => step.widened).map((step) => step.price_scaled)
    expect(widened).toEqual(r16.map((one) => one.to_scaled))
    expect(widened).toEqual([413_500, 413_000])
  })
})
