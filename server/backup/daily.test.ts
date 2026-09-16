import { describe, expect, it } from 'vitest'

import { isDayCovered } from './daily.ts'

/** The one decision the automatic backup makes (D-212), on the text of the instant — no `Date` involved. */
describe('isDayCovered', () => {
  it.each([
    ['nothing backed up yet', '2026-09-16', [], false],
    ['backed up earlier today', '2026-09-16', ['2026-09-16T08:12:00+03:30'], true],
    ['last backed up yesterday', '2026-09-16', ['2026-09-15T23:59:59+03:30', '2026-09-14T10:00:00+03:30'], false],
    // The New York close, journalled after local midnight: the backup's own local digits say the 17th.
    ['backed up after local midnight, asked about the next day', '2026-09-17', ['2026-09-17T00:40:00+03:30'], true],
    ['only a backup from a later day (a clock set back)', '2026-09-16', ['2026-09-18T10:00:00+03:30'], false],
    ['today, behind a backup stamped later (a clock set back)', '2026-09-16', ['2026-09-18T10:00:00+03:30', '2026-09-16T09:00:00+03:30'], true],
  ])('%s', (_, today, kept, expected) => {
    expect(isDayCovered(today, kept)).toBe(expected)
  })
})
