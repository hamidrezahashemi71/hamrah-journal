import { describe, expect, it } from 'vitest'

import type { SimClock } from '../../shared/sim/clock.ts'
import { veilOf } from '../features/sim/dateVeil.ts'
import { parseRoute, routeToHash, type Route } from './routes.ts'

/**
 * **A random day's date, never in the address** (SIM-3d, D-759): under a veil every day of the journal is written as the
 * token, which reads back as the played day — or, before the simulator's clock has loaded, as a day not yet known.
 * His journal has no veil, so the token is never written there.
 */
const DAY = '2025-03-12'
const ON_DAY: Route = { name: 'month', accountId: 'sim-1', month: '2025-03', day: DAY }

const clock = (hidden: boolean): SimClock => ({
  ok: true, t: 1_741_741_500, anchor: { t: 1_741_741_500, wall_ms: 1, speed: 1, playing: false, hide_dates: hidden },
  broker_offset_minutes: 120, symbol: 'XAUUSD', spread: '16', first_time: 1_741_741_500, quote: null, slippage_points: 0,
})

describe('the veiled day’s address', () => {
  it('is a token with no date, for the played day and for any other a move would reach', () => {
    const veil = { day: DAY }
    expect(routeToHash(ON_DAY, veil)).toBe('#/accounts/sim-1/played')
    expect(routeToHash({ ...ON_DAY, month: '2025-02', day: '2025-02-28' }, veil)).toBe('#/accounts/sim-1/played')
    expect(routeToHash({ ...ON_DAY, day: null }, veil)).not.toMatch(/\d{4}-\d{2}/)
  })

  it('reads back as the played day', () => {
    expect(parseRoute('#/accounts/sim-1/played', { day: DAY })).toEqual(ON_DAY)
  })

  it('reads as a day not yet known before the clock has loaded — and the page is veiled then', () => {
    expect(veilOf(true, null, () => DAY)).toEqual({ day: null })
    expect(parseRoute('#/accounts/sim-1/played', { day: null })).toEqual({ name: 'played', accountId: 'sim-1' })
    expect(routeToHash(ON_DAY, { day: null })).toBe('#/accounts/sim-1/played')
  })

  it('is lifted when the dates are shown: the token is then a day to go back to, and a day is written as itself', () => {
    expect(veilOf(true, clock(false), () => DAY)).toBeNull()
    expect(parseRoute('#/accounts/sim-1/played', null)).toEqual({ name: 'played', accountId: 'sim-1' })
    expect(routeToHash(ON_DAY, null)).toBe(`#/accounts/sim-1/2025-03?day=${DAY}`)
    expect(veilOf(true, clock(true), () => DAY)).toEqual({ day: DAY })
  })

  it('is never on his journal, whatever a clock says', () => {
    expect(veilOf(false, clock(true), () => DAY)).toBeNull()
    expect(veilOf(false, null, () => DAY)).toBeNull()
    expect(routeToHash(ON_DAY)).toBe(`#/accounts/sim-1/2025-03?day=${DAY}`)
  })
})
