import { describe, expect, it } from 'vitest'

import { dayToFollow } from './followClockDay.ts'

/** The simulator's day page and its clock (F3, D-742): the owner's run, then each rule alone. */
describe('dayToFollow', () => {
  it('his first run: the replay restarted on 21 Oct while the page was on 22 Oct — the page goes to 21, not 22', () => {
    expect(dayToFollow('2026-10-22', null, '2026-10-21')).toBe('2026-10-21')
    expect(dayToFollow('2026-10-22', '2026-10-22', '2026-10-21')).toBe('2026-10-21')
  })

  it('a page on today follows the clock into the next day', () => {
    expect(dayToFollow('2026-10-21', '2026-10-21', '2026-10-22')).toBe('2026-10-22')
  })

  it('leaves a page on today, on an earlier day he chose, or with no day selected', () => {
    expect(dayToFollow('2026-10-21', null, '2026-10-21')).toBeNull()
    expect(dayToFollow('2026-10-21', '2026-10-21', '2026-10-21')).toBeNull()
    expect(dayToFollow('2026-10-19', '2026-10-21', '2026-10-22')).toBeNull()
    expect(dayToFollow(null, '2026-10-21', '2026-10-22')).toBeNull()
  })
})
