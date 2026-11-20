import { describe, expect, it } from 'vitest'

import { lifeWarnings, type LifeFacts } from './life-warnings.ts'

/**
 * **What his order's life runs into** (UX-11A2 item 6, D-1034): a news window it crosses, his allowed hours it outlives —
 * each a ⚠, never a refusal. Broker = UTC+2, his clock = UTC+3:30 (Tehran), so his clock is the broker's + 1:30.
 * Red-proofed against this file alone: the overlap made `<=` at the window's open edge; the hours walk taken one minute
 * past the order's end.
 */
const at = (clock: string): number => Date.UTC(2026, 10, 19, ...(clock.split(':').map(Number) as [number, number])) / 1000
const NOW = at('12:00')
const NFP = { from_broker_unix: at('15:15'), to_broker_unix: at('15:45'), names: ['Nonfarm Payrolls'] }
const CPI = { from_broker_unix: at('17:15'), to_broker_unix: at('17:45'), names: ['CPI m/m', 'Core CPI m/m'] }
const QUIET: LifeFacts = { news: [], hours: null }
// His allowed hours, his clock: 10:30 → 17:00 = the broker's 09:00 → 15:30.
const HOURS = { from_minute: 10 * 60 + 30, to_minute: 17 * 60, brokerOffsetMinutes: 120, localOffsetMinutes: 210 }

describe('a news window the life crosses', () => {
  it('names every window between now and the order’s end, in the day’s order', () => {
    expect(lifeWarnings(NOW, at('18:00'), { ...QUIET, news: [NFP, CPI] })).toEqual([{ key: 'life-news', windows: [NFP, CPI] }])
    expect(lifeWarnings(NOW, at('15:20'), { ...QUIET, news: [NFP, CPI] })).toEqual([{ key: 'life-news', windows: [NFP] }])
  })

  it('says nothing for an order that ends as a window opens, or for one opened after the window closed', () => {
    expect(lifeWarnings(NOW, at('15:15'), { ...QUIET, news: [NFP] })).toEqual([])
    expect(lifeWarnings(at('15:45'), at('16:30'), { ...QUIET, news: [NFP] })).toEqual([])
  })

  it('a window already open now is crossed', () => {
    expect(lifeWarnings(at('15:30'), at('16:00'), { ...QUIET, news: [NFP] })).toEqual([{ key: 'life-news', windows: [NFP] }])
  })

  it('no calendar is no row — never "no news" (scope-warden)', () => {
    expect(lifeWarnings(NOW, at('18:00'), { news: null, hours: null })).toEqual([])
  })
})

describe('his allowed hours the life outlives (R7, his clock)', () => {
  it('says so when the order is still waiting after his hours end', () => {
    expect(lifeWarnings(NOW, at('16:00'), { news: [], hours: HOURS })).toEqual([{ key: 'life-hours', to_minute: 17 * 60 }])
  })

  it('an order ending at the hours’ end does not outlive them', () => {
    expect(lifeWarnings(NOW, at('15:30'), { news: [], hours: HOURS })).toEqual([])
    expect(lifeWarnings(NOW, at('15:31'), { news: [], hours: HOURS })).toEqual([{ key: 'life-hours', to_minute: 17 * 60 }])
  })

  it('now outside his hours is S6’s ✖ already — not said twice', () => {
    expect(lifeWarnings(at('16:00'), at('20:00'), { news: [], hours: HOURS })).toEqual([])
  })

  it('a window across his midnight: 22:00 → 02:00 his clock, an order running past 02:00', () => {
    const night = { ...HOURS, from_minute: 22 * 60, to_minute: 2 * 60 }
    // His 23:30 = the broker's 22:00; his 02:30 = the broker's 01:00 (the next broker day — the life walks across it).
    expect(lifeWarnings(at('22:00'), at('22:00') + 3 * 3600, { news: [], hours: night })).toEqual([{ key: 'life-hours', to_minute: 2 * 60 }])
    expect(lifeWarnings(at('22:00'), at('22:00') + 2 * 3600, { news: [], hours: night })).toEqual([])
  })

  it('both at once, news first', () => {
    expect(lifeWarnings(NOW, at('16:00'), { news: [NFP], hours: HOURS }).map((warning) => warning.key)).toEqual(['life-news', 'life-hours'])
  })
})
