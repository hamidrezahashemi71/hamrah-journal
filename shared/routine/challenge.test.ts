import { describe, expect, it } from 'vitest'

import { challengeDayState, challengeOf, type ChallengeTrade } from './challenge.ts'

const onList = (day: string): ChallengeTrade => ({ journal_day: day, setup: 'SP2L 1.1', setup_outside: false, setup_named_after_close: false })

/**
 * **Ten days of the challenge** (SMB7-C, the brief's fixture): switched on Monday 2026-11-02, read on Wednesday 11-11.
 * A zero-trade day he finished the routine on (11-04) is kept; a zero-trade day without it (11-05) and the weekend are
 * neither; a `setup_outside` day (11-03), an untagged day (11-06) and a «Main» day (11-10) are broken — «Main» is never
 * outside the list (HOUG-1, D-1026), so 11-10 is broken by the challenge's own rule: a day on it is no book play (D3).
 */
const TEN_DAYS: readonly ChallengeTrade[] = [
  onList('2026-11-02'), onList('2026-11-02'),
  { journal_day: '2026-11-03', setup: 'BLSH 1.0', setup_outside: true, setup_named_after_close: false },
  { journal_day: '2026-11-06', setup: null, setup_outside: false, setup_named_after_close: null },
  onList('2026-11-09'),
  onList('2026-11-10'), { journal_day: '2026-11-10', setup: 'Main', setup_outside: false, setup_named_after_close: false },
  onList('2026-11-11'),
  // Outside the window: the day before it began, and after today.
  { journal_day: '2026-11-01', setup: null, setup_outside: false, setup_named_after_close: null },
  { journal_day: '2026-11-12', setup: null, setup_outside: false, setup_named_after_close: null },
]

const ROUTINE = new Set(['2026-11-04', '2026-11-09'])

describe('the 30-day one-setup challenge (S7, R2)', () => {
  it('counts the ten days: adherent, broken by date, empty — never reset', () => {
    const challenge = challengeOf({ from: '2026-11-02', listOn: true, today: '2026-11-11', trades: TEN_DAYS, routineDays: ROUTINE })
    expect(challenge).toMatchObject({ state: 'ON', from: '2026-11-02', to: '2026-12-01', day_n: 10, over: false, adherent: 4, broken: ['2026-11-03', '2026-11-06', '2026-11-10'] })
    if (challenge.state !== 'ON') throw new Error('expected the challenge on')
    expect(challenge.days.map((one) => `${one.day.slice(5)} ${one.state}`)).toEqual([
      '11-02 ADHERENT', '11-03 BROKEN', '11-04 ADHERENT', '11-05 EMPTY', '11-06 BROKEN',
      '11-07 EMPTY', '11-08 EMPTY', '11-09 ADHERENT', '11-10 BROKEN', '11-11 ADHERENT',
    ])
  })

  it('a day with no trade is kept only when the routine finished on it', () => {
    expect(challengeDayState([], true)).toBe('ADHERENT')
    expect(challengeDayState([], false)).toBe('EMPTY')
  })

  it('one trade off the rule breaks the day, whatever the others did — a finished routine does not mend it', () => {
    expect(challengeDayState([onList('d'), { journal_day: 'd', setup: 'BLSH 1.0', setup_outside: true, setup_named_after_close: false }], true)).toBe('BROKEN')
    // Not stamped: it cannot be shown on the list, so it is not kept.
    expect(challengeDayState([{ journal_day: 'd', setup: 'SP2L 1.1', setup_outside: null, setup_named_after_close: false }], false)).toBe('BROKEN')
  })

  it('a setup put on the trade after it had closed breaks the day, on the list or not — the evening never mends it', () => {
    const late: ChallengeTrade = { ...onList('d'), setup_named_after_close: true }
    expect(challengeDayState([late], true)).toBe('BROKEN')
    expect(challengeDayState([onList('d'), late], false)).toBe('BROKEN')
    // Not known to be in time: it cannot be shown to be, so it is not kept — as a trade that was not stamped is not.
    expect(challengeDayState([{ ...onList('d'), setup_named_after_close: null }], false)).toBe('BROKEN')
  })

  it('stops at day 30 and says it is over', () => {
    const challenge = challengeOf({ from: '2026-11-02', listOn: true, today: '2026-12-15', trades: TEN_DAYS, routineDays: ROUTINE })
    expect(challenge).toMatchObject({ state: 'ON', to: '2026-12-01', day_n: 30, over: true, adherent: 4 })
  })

  it('off says nothing, and an account with no setup list counts nothing', () => {
    expect(challengeOf({ from: null, listOn: true, today: '2026-11-11', trades: TEN_DAYS, routineDays: ROUTINE })).toEqual({ state: 'OFF' })
    expect(challengeOf({ from: '2026-11-02', listOn: false, today: '2026-11-11', trades: TEN_DAYS, routineDays: ROUTINE })).toEqual({ state: 'NO_LIST', from: '2026-11-02' })
  })

  it('switched on today: day 1, nothing yet', () => {
    expect(challengeOf({ from: '2026-11-10', listOn: true, today: '2026-11-10', trades: [], routineDays: new Set() })).toMatchObject({ day_n: 1, adherent: 0, broken: [] })
  })
})
