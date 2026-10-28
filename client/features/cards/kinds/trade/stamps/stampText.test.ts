import { describe, expect, it } from 'vitest'

import { MOOD_LABELS } from '../../../../../../shared/day-mood/labels.ts'
import type { Mood } from '../../../../../../shared/schemas/day-mood.ts'
import type { TradeStamps } from '../../../../../../shared/trade-stamps/stamps.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'
import { STAMP_SEPARATOR, stampParts } from './stampText.ts'

const NAMES = Object.fromEntries(Object.entries(MOOD_LABELS).map(([mood, label]) => [mood, label.fa])) as Record<Mood, string>
const NONE: TradeStamps = {
  has_plan: false, plan_age_min: null, since_last_loss_min: null, trade_no: null, streak_before: [],
  session: null, minutes_to_ny_open: null, entry_mood: null, entry_source: null, alive_tomorrow: null, setup_outside: false,
}
const line = (stamps: Partial<TradeStamps>, words = fa): string => stampParts({ ...NONE, ...stamps }, words, NAMES).join(STAMP_SEPARATOR)

describe('a trade’s stamp line', () => {
  it('reads every part in order', () => {
    expect(line({ session: 'london', trade_no: 2, streak_before: ['L', 'W'], has_plan: true, plan_age_min: 11, since_last_loss_min: 45, entry_mood: 'GREEDY' }))
      .toBe('لندن · معاملهٔ 2 · قبلی: ضرر، سود · پلن 11 دقیقه قبل از ورود · 45 دقیقه بعد از آخرین ضرر · حال: حریص/FOMO')
  })

  it('reads the 2026-10-20 second trade as he did: no plan, 5 after the loss, 69 to New York', () => {
    expect(line({ session: 'london', minutes_to_ny_open: 69, trade_no: 2, streak_before: ['L'], since_last_loss_min: 5 }))
      .toBe('لندن · 69 دقیقه تا باز شدن نیویورک · معاملهٔ 2 · قبلی: ضرر · بدون پلن · 5 دقیقه بعد از آخرین ضرر')
  })

  it('reads the 2026-10-12 21:21 trade: plan 4 minutes before', () => {
    expect(line({ session: 'new_york', trade_no: 2, streak_before: ['W'], has_plan: true, plan_age_min: 4 }))
      .toBe('نیویورک · معاملهٔ 2 · قبلی: سود · پلن 4 دقیقه قبل از ورود')
  })

  it('ends with where the entry came from — and says nothing when that is not known (EXEC-1)', () => {
    expect(line({ has_plan: true, plan_age_min: 30, entry_source: 'PLAN_EXECUTOR' })).toBe('پلن 30 دقیقه قبل از ورود · از پلن')
    expect(line({ entry_source: 'MANUAL' })).toBe('بدون پلن · دستی')
    expect(line({ entry_source: 'PLAN_EXECUTOR' }, en)).toBe('no plan · from plan')
  })

  it('ends with «فردا» as the guard froze it, and the setup lock — nothing for a state not recorded (SURVIVE-1)', () => {
    expect(line({ entry_source: 'MANUAL', alive_tomorrow: 'at_risk', setup_outside: true })).toBe('بدون پلن · دستی · فردا: در خطر · ستاپ خارج از فهرست')
    expect(line({ alive_tomorrow: 'yes' }, en)).toBe('no plan · tomorrow: yes')
  })

  it('leaves out every part that does not exist — only «بدون پلن» is said', () => {
    expect(stampParts(NONE, fa, NAMES)).toEqual(['بدون پلن'])
  })

  it('says nothing of a plan it could not date before the fill', () => {
    expect(stampParts({ ...NONE, has_plan: true }, fa, NAMES)).toEqual([])
  })

  it('has the same parts in English', () => {
    expect(line({ session: 'overlap', trade_no: 3, streak_before: ['L', 'B'], has_plan: true, plan_age_min: 0 }, en))
      .toBe('London/New York overlap · trade 3 · before: loss, breakeven · plan 0 min before entry')
  })
})
