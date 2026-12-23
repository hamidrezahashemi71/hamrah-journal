import { describe, expect, it } from 'vitest'

import { callsFor, currentContext } from './alignment.ts'

/**
 * **A symbol's calls** (DAY-SYMBOLS-1, D-1218): its own and the ones from before 0095 that name none, which still apply
 * to every symbol of their day; another symbol's never. The order is kept, so the latest is still the call in force.
 */
const call = (id: string, context: 'UP' | 'DOWN' | 'RANGE', symbol: string | null, minute: number) =>
  ({ id, context, symbol, set_at: `2026-12-15T10:${String(minute).padStart(2, '0')}:00+03:30` })

const DAY = [
  call('old', 'RANGE', null, 0),
  call('gold-1', 'UP', 'XAUUSD', 5),
  call('dow-1', 'DOWN', 'US30', 10),
  call('gold-2', 'DOWN', 'XAUUSD', 15),
  call('dow-2', 'RANGE', 'US30', 20),
]

describe('callsFor', () => {
  it('keeps the symbol’s own calls and the ones that name none, in their order, and leaves another symbol’s out', () => {
    expect(callsFor(DAY, 'XAUUSD').map((row) => row.id)).toEqual(['old', 'gold-1', 'gold-2'])
    expect(callsFor(DAY, 'US30').map((row) => row.id)).toEqual(['old', 'dow-1', 'dow-2'])
  })

  it('leaves each symbol its own call in force — another symbol’s later call is never it', () => {
    expect(currentContext(callsFor(DAY, 'XAUUSD'))?.id).toBe('gold-2')
    expect(currentContext(callsFor(DAY, 'US30'))?.id).toBe('dow-2')
  })

  it('gives a symbol no call of its own only the calls that name none', () => {
    expect(callsFor(DAY, 'US500').map((row) => row.id)).toEqual(['old'])
    expect(callsFor([], 'XAUUSD')).toEqual([])
  })
})
