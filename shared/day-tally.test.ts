import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST } from './card-kinds/index.ts'
import { dayTally } from './day-tally.ts'

/** The day's tally (14f, D-221). Named kinds are the point of a test (see `no-kind-literals.test.ts`). */
describe('dayTally', () => {
  it('sets two trades beside one result', () => {
    expect(dayTally(['PLAN', 'TRADE', 'TRADE', 'RESULT', 'NOTE'])).toEqual({ opened: 2, settled: 1 })
  })

  /** D-340 (23B-4): a deposit or a withdrawal is not a trade and closes none — the tally never counts one. */
  it('counts no deposit or withdrawal as a trade or a result', () => {
    expect(dayTally(['TRADE', 'BALANCE', 'RESULT', 'BALANCE'])).toBeNull()
    expect(dayTally(['TRADE', 'TRADE', 'BALANCE', 'RESULT'])).toEqual({ opened: 2, settled: 1 })
  })

  it('says nothing when every trade has a result', () => {
    expect(dayTally(['TRADE', 'RESULT', 'TRADE', 'RESULT'])).toBeNull()
  })

  it('says nothing on a day with no cards, or no trades', () => {
    expect(dayTally([])).toBeNull()
    expect(dayTally(['ANALYSIS', 'PLAN', 'NOTE'])).toBeNull()
  })

  /** A result filed under a day with no trade — a position from yesterday — has nothing to be set beside. */
  it('says nothing for results with no trades to close', () => {
    expect(dayTally(['RESULT'])).toBeNull()
  })

  /** More results than trades: two results for one trade closed in parts. Still a difference, still stated. */
  it('states more results than trades as it stands', () => {
    expect(dayTally(['TRADE', 'RESULT', 'RESULT'])).toEqual({ opened: 1, settled: 2 })
  })

  it('counts a trade without a result', () => {
    expect(dayTally(['TRADE'])).toEqual({ opened: 1, settled: 0 })
  })

  /**
   * The tally's sentence names trades and results (`journal` words). If a second pair is ever declared, that
   * sentence would be wrong for it without a word — so the registry's one pair is pinned here.
   */
  it('reads the one pair the registry declares: a result closes a trade', () => {
    const pairs = CARD_KIND_LIST.filter((kind) => kind.settles !== null).map((kind) => [kind.id, kind.settles])
    expect(pairs).toEqual([['RESULT', 'TRADE']])
  })
})
