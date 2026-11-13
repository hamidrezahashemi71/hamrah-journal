import { describe, expect, it } from 'vitest'

import type { WholeCalendar } from '../live/calendar-source.ts'
import { newsBlocked } from './rows.ts'

/**
 * **The news flag says what was checked, and nothing more** (SIG-A item 3, D-856, D-859): 1 a release of the symbol's
 * currencies within ±15 minutes, 0 none — and NULL whenever nothing could be checked: no calendar, a calendar that does
 * not cover the half hour, or a symbol whose currencies cannot be named.
 */
const AT = 1_791_286_560
const CALENDAR: WholeCalendar = {
  written_unix: AT - 3600, from_unix: AT - 86_400, to_unix: AT + 86_400,
  events: [{ value_id: '1', event_id: '2', at_unix: AT + 600, currency: 'USD', code: 'cpi', name: 'CPI', importance: 'HIGH' }],
}

describe('newsBlocked', () => {
  // GREEN-4 (D-985). Red-proof, against this file alone: `isHigh` taken out of `activeCurrencies` — the signal was blocked.
  it('is 0 for a medium release of the symbol\'s currency inside the 15 minutes: a medium release blocks no signal', () => {
    const medium: WholeCalendar = { ...CALENDAR, events: CALENDAR.events.map((event) => ({ ...event, importance: 'MEDIUM' as const })) }
    expect(newsBlocked(medium, 'XAUUSD', AT)).toBe(0)
  })

  it('is 1 for a release of the symbol\'s currency within 15 minutes, 0 beyond', () => {
    expect(newsBlocked(CALENDAR, 'XAUUSD', AT)).toBe(1)
    expect(newsBlocked(CALENDAR, 'XAUUSD', AT + 600 + 16 * 60)).toBe(0)
    expect(newsBlocked(CALENDAR, 'EURJPY', AT)).toBe(0)
  })

  it.each([['GOLD'], ['US30'], ['NAS100']])('is unknown for %s — its currencies cannot be named, so nothing was checked', (symbol) => {
    expect(newsBlocked(CALENDAR, symbol, AT)).toBeNull()
  })

  it('is unknown with no calendar, or one that does not cover the half hour', () => {
    expect(newsBlocked(null, 'XAUUSD', AT)).toBeNull()
    expect(newsBlocked({ ...CALENDAR, to_unix: AT + 600 }, 'XAUUSD', AT)).toBeNull()
  })
})
