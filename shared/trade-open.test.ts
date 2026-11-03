import { describe, expect, it } from 'vitest'

import { isOpenTrade } from './trade-open.ts'

/**
 * **Whether a position is still open, by what the journal holds** (LIVE-1) — an unknown is never read as open.
 * Red-proof: the ticket rule dropped (the typed-trade case red — `data-integrity-reviewer`'s M1).
 */
const TICKETED = { volume_lots_hundredths: 10, mt5_ticket: 'DEAL:1001', mt5_position_ticket: null }

describe('isOpenTrade', () => {
  it('is open while nothing has settled a position MetaTrader holds', () => {
    expect(isOpenTrade(TICKETED, [])).toBe(true)
    expect(isOpenTrade({ ...TICKETED, mt5_ticket: null, mt5_position_ticket: 'POSITION:77' }, [])).toBe(true)
  })

  it('is never open for a trade he typed — no ticket, so nothing could ever say it closed', () => {
    expect(isOpenTrade({ ...TICKETED, mt5_ticket: null }, [])).toBe(false)
  })

  it('is open after a partial close, and closed once the closes add up to what was opened', () => {
    expect(isOpenTrade(TICKETED, [{ closed_volume_lots_hundredths: 4 }])).toBe(true)
    expect(isOpenTrade(TICKETED, [{ closed_volume_lots_hundredths: 4 }, { closed_volume_lots_hundredths: 6 }])).toBe(false)
  })

  it('is closed when a close does not say how much, or the trade does not say what it opened', () => {
    expect(isOpenTrade(TICKETED, [{ closed_volume_lots_hundredths: null }])).toBe(false)
    expect(isOpenTrade({ ...TICKETED, volume_lots_hundredths: null }, [{ closed_volume_lots_hundredths: 4 }])).toBe(false)
  })
})
