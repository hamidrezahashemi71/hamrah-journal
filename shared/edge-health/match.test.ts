import { describe, expect, it } from 'vitest'

import { e1Window, matchTrades, type MatchSignal, type MatchTrade } from './match.ts'

/**
 * **His trade, matched to a signal by when it filled** (the owner's ruling R2 of 2026-11-02, D-887): inside the signal's
 * E1 window — the key bar's close to the close of the sixth bar after it — on the same symbol and side; one ↔ one.
 */

const T = Date.UTC(2026, 9, 14, 10, 30) / 1000
const min = (minutes: number, seconds = 0): number => T + minutes * 60 + seconds
const rows = (from: number, count: number): number[] => Array.from({ length: count }, (_, index) => min(from + index))

function signal(id: string, at: number, side: MatchSignal['side'] = 'LONG', symbol = 'XAUUSD'): MatchSignal {
  return { id, symbol, side, signal_time: min(at), ...e1Window(min(at + 1), rows(at + 2, 6)) }
}
const trade = (id: string, entry: number, side: MatchTrade['side'] = 'LONG', symbol = 'XAUUSD'): MatchTrade => ({ id, symbol, side, entry_time: entry })

describe('the E1 window', () => {
  it('runs from the key bar\'s close to the close of the sixth row after it', () => {
    expect(e1Window(min(1), rows(2, 6))).toEqual({ window_from: min(2), window_to: min(8) })
    // Fewer rows read (the bars end): up to the last one's close.
    expect(e1Window(min(1), rows(2, 2))).toEqual({ window_from: min(2), window_to: min(4) })
  })

  it.each([
    ['at the key bar\'s close', min(2), true],
    ['in the sixth wait bar', min(7, 59), true],
    ['a second before the key bar closes', min(1, 59), false],
    ['at the sixth wait bar\'s close', min(8), false],
  ])('a fill %s → %s', (_, entry, kept) => {
    expect(matchTrades([signal('s', 0)], [trade('t', entry)]).has('s')).toBe(kept)
  })
})

describe('one trade ↔ one signal', () => {
  it('matches only its own symbol and side', () => {
    expect(matchTrades([signal('s', 0)], [trade('short', min(3), 'SHORT'), trade('eur', min(3), 'LONG', 'EURUSD')]).size).toBe(0)
  })

  it('gives a trade inside two windows to the earlier signal alone', () => {
    expect([...matchTrades([signal('later', 1), signal('first', 0)], [trade('t', min(4))])]).toEqual([['first', 't']])
  })

  it('keeps the earliest of two trades in a window, the other free for the next signal', () => {
    expect([...matchTrades([signal('a', 0), signal('b', 1)], [trade('second', min(5)), trade('first', min(3))])]).toEqual([['a', 'first'], ['b', 'second']])
  })
})
