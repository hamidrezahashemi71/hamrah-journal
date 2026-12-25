import { describe, expect, it } from 'vitest'

import type { DayContext } from '../../shared/schemas/day-context.ts'
import type { Sp2lHit } from '../../shared/sp2l/detect.ts'
import type { WholeCalendar } from '../live/calendar-source.ts'
import { newsBlocked, signalRows } from './rows.ts'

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

/**
 * **A hit is kept, or dropped, by its own symbol's call** (DAY-SYMBOLS-1, D-1223). A hit on the other side is never
 * written, so one dropped by another symbol's structure could not be found again.
 *
 * Red-proof, against this file alone: `signalRows` reading every symbol's calls.
 */
describe('signalRows — the call is the pass’s symbol’s', () => {
  const hit = (side: 'LONG' | 'SHORT'): Sp2lHit => ({ signal_time: AT - 60, key_time: AT - 60, side, e1_scaled: 415_000, sl_scaled: 414_000, tp_scaled: 417_000, atr_scaled: 150 })
  const call = (symbol: string | null, context: DayContext['context'], minutesBefore: number): DayContext => ({
    id: '00000000-0000-4000-8000-0000000000c1', account_id: '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803', day: '2026-10-06', symbol, context, note: '',
    set_at: new Date((AT - minutesBefore * 60) * 1000).toISOString(), source: 'OWNER', measured_at: null,
  })
  const kept = (symbol: string, calls: readonly DayContext[]): string[] =>
    signalRows([hit('LONG'), hit('SHORT')], { accountId: 'a', symbol, priceScale: 100, offsetMinutes: 0, calls, calendar: null, detectedAt: '', newId: () => 'id' }).map((row) => `${row.side} ${row.context_in_force}`)

  it('drops no hit for another symbol’s call, and stamps none', () => {
    expect(kept('US500', [call('XAUUSD', 'DOWN', 30)])).toEqual(['LONG NONE', 'SHORT NONE'])
  })

  it('reads its own call though another symbol was called later', () => {
    const calls = [call('XAUUSD', 'UP', 30), call('US500', 'DOWN', 10)]
    expect(kept('XAUUSD', calls)).toEqual(['LONG UP'])
    expect(kept('US500', calls)).toEqual(['SHORT DOWN'])
  })

  it('reads a call from before the symbols as every symbol’s', () => {
    expect(kept('US500', [call(null, 'DOWN', 30)])).toEqual(['SHORT DOWN'])
  })
})
