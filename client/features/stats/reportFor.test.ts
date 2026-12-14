import { describe, expect, it } from 'vitest'

import { reportFor } from './reportFor.ts'
import { REPORT } from './stats-fixture.ts'

/** **Which figures «آمار» keeps while it reads again** (D-1190). Red-proof, this file alone: the period left out of the comparison. */
describe('the figures kept while the page reads again', () => {
  const asked = { accountId: REPORT.account_id, from: REPORT.from, to: REPORT.to }
  it('stay for the same account and period', () => {
    expect(reportFor(REPORT, asked)).toBe(REPORT)
  })
  it('are never drawn for another account or period, nor before there are any', () => {
    for (const other of [{ accountId: 'another' }, { from: '2026-10-19' }, { to: '2026-10-23' }]) expect(reportFor(REPORT, { ...asked, ...other })).toBeNull()
    expect(reportFor(null, asked)).toBeNull()
  })
})
