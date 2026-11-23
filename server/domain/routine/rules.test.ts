import { describe, expect, it } from 'vitest'

import type { DayRoutineRow } from '../../../shared/schemas/day-routine.ts'
import { finishDecision, noTradeDecision, routineDeadline, routineRefusal } from './rules.ts'

const ROW: DayRoutineRow = {
  account_id: '11111111-1111-4111-8111-111111111111', broker_day: '2026-11-10', prep_confirmed_at: null, strength: null,
  no_trade_card_id: null, finished_at: null, skipped_steps: null,
}
const NOTE = '22222222-2222-4222-8222-222222222222'

describe('«آیین پیش‌بازار» — the rules of its writes (SMB7-C)', () => {
  it('only the current broker day takes it, and never the simulator', () => {
    expect(routineRefusal({ account_type: 'PROP' }, 'OK')).toBeNull()
    expect(routineRefusal({ account_type: 'LIVE' }, 'NOT_TODAY')).toBe('NOT_TODAY')
    expect(routineRefusal({ account_type: 'DEMO' }, 'NO_CLOCK')).toBe('NO_CLOCK')
    expect(routineRefusal({ account_type: 'SIM' }, 'OK')).toBe('SIM')
  })

  it('the No-Trade line is written once: a day holding its note answers ALREADY', () => {
    expect(noTradeDecision(null)).toBe('WRITE')
    expect(noTradeDecision({ ...ROW, prep_confirmed_at: '2026-11-10T10:02:00+03:30' })).toBe('WRITE')
    expect(noTradeDecision({ ...ROW, no_trade_card_id: NOTE })).toBe('ALREADY')
  })

  it('the finish needs the No-Trade line, and is written once', () => {
    expect(finishDecision(null)).toBe('NO_TRADE_LINE')
    expect(finishDecision({ ...ROW, prep_confirmed_at: '2026-11-10T10:02:00+03:30' })).toBe('NO_TRADE_LINE')
    expect(finishDecision({ ...ROW, no_trade_card_id: NOTE })).toBe('FINISH')
    expect(finishDecision({ ...ROW, no_trade_card_id: NOTE, finished_at: '2026-11-10T10:14:00+03:30', skipped_steps: [] })).toBe('ALREADY')
    // A note destroyed after the finish leaves the finish standing: the fact was true when it was written.
    expect(finishDecision({ ...ROW, finished_at: '2026-11-10T10:14:00+03:30', skipped_steps: ['SILENCE'] })).toBe('ALREADY')
  })

  it('names the morning’s end — the broker’s 10:30 that day — by the measured offset, and nothing without one (UX-11 item 20)', () => {
    expect(routineDeadline('2026-11-10', 120)).toBe('2026-11-10T08:30:00.000Z') // winter, +02:00
    expect(routineDeadline('2026-10-20', 180)).toBe('2026-10-20T07:30:00.000Z') // summer, +03:00
    expect(routineDeadline('2026-11-10', 0)).toBe('2026-11-10T10:30:00.000Z')
    expect(routineDeadline('2026-11-10', undefined)).toBeNull()
  })
})
