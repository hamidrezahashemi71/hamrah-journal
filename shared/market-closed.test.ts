import { describe, expect, it } from 'vitest'

import { isMarketClosedDay } from './market-closed.ts'

/**
 * **Saturday and Sunday, by the tab's own date** (FIELD-2 item 2, D-631).
 *
 * Red-proofs, each a mutation of `market-closed.ts` run against this file alone, each red: Friday counted as closed;
 * Sunday missed; the month not shifted to JavaScript's zero-based one. (The weekday read in this machine's zone would
 * be red only west of UTC — not his machine — so it is not claimed as a red-proof here.)
 */
describe('isMarketClosedDay', () => {
  it('a week: Saturday and Sunday closed, Monday to Friday open', () => {
    const week = ['2026-10-16', '2026-10-17', '2026-10-18', '2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22']
    expect(week.map(isMarketClosedDay)).toEqual([false, true, true, false, false, false, false])
  })

  it('across a month’s end and a year’s end', () => {
    expect(['2026-02-28', '2026-03-01', '2026-03-02'].map(isMarketClosedDay)).toEqual([true, true, false])
    expect(['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'].map(isMarketClosedDay)).toEqual([false, false, true, true, false])
  })
})
