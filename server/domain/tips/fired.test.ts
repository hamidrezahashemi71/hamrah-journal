import { describe, expect, it } from 'vitest'

import { NO_TIP_EVENTS, tipEventsOf } from '../../../shared/tips/events.ts'
import { makeCardOfKind, makeResultCard, makeTradeCard } from '../../test-support/fixtures.ts'
import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import { firedOnReview, firedToday, momentsToAsk, type TodayFacts } from './fired.ts'
import { ACCOUNT, DAY } from '../../test-support/tips.ts'

/** **Which moments hold, and the card each belongs to** (MENTOR-1B, spec §4's "fires when"). */
const QUIET: TodayFacts = { events: NO_TIP_EVENTS, moodGateOpen: false, budget: null, trades: null, firstLook: false }
const at = (clock: string): string => `${DAY}T${clock}:00+03:30`

describe('firedToday', () => {
  it('fires nothing on a quiet day', () => {
    expect(firedToday(QUIET)).toEqual([])
  })

  it('names each moment from its fact, in the registry’s priority order', () => {
    const all: TodayFacts = {
      events: { AFTER_LOSS: 'a', SECOND_LOSS_TODAY: 'b', PLANNED_WIN: 'c', NO_PLAN_TRADE: 'd' },
      moodGateOpen: true, budget: { used_minor: 75, budget_minor: 100 }, trades: { n: 2, max: 2 }, firstLook: true,
    }
    expect(firedToday(all)).toEqual(['MOOD_END_OF_DAY', 'SECOND_LOSS_TODAY', 'AFTER_LOSS', 'PLANNED_WIN', 'NEAR_DAILY_CAP', 'TRADE_COUNT_REACHED', 'NO_PLAN_TRADE', 'PRE_SESSION'])
  })

  it('reads 75 % of the budget in whole minor units, and nothing of a budget not set', () => {
    expect(firedToday({ ...QUIET, budget: { used_minor: 160_650, budget_minor: 214_200 } })).toEqual(['NEAR_DAILY_CAP'])
    expect(firedToday({ ...QUIET, budget: { used_minor: 160_649, budget_minor: 214_200 } })).toEqual([])
    expect(firedToday({ ...QUIET, budget: { used_minor: 5, budget_minor: 0 } })).toEqual([])
  })

  it('reaches the trade count at his most, not before', () => {
    expect(firedToday({ ...QUIET, trades: { n: 1, max: 2 } })).toEqual([])
    expect(firedToday({ ...QUIET, trades: { n: 3, max: 2 } })).toEqual(['TRADE_COUNT_REACHED'])
  })
})

describe('firedOnReview — GREEN_DAY_CLOSE', () => {
  it('fires on a reviewed day with net R above zero and no level-3 alert, and not otherwise', () => {
    expect(firedOnReview({ r_sum_hundredths: 120, level3: false })).toEqual(['GREEN_DAY_CLOSE'])
    expect(firedOnReview({ r_sum_hundredths: 120, level3: true })).toEqual([])
    expect(firedOnReview({ r_sum_hundredths: 0, level3: false })).toEqual([])
    expect(firedOnReview({ r_sum_hundredths: null, level3: false })).toEqual([])
  })
})

describe('momentsToAsk — dropped, not queued', () => {
  const none = { dropped: new Set<string>(), shownToday: new Set<string>() }

  it('asks every fresh moment while flat or unknown', () => {
    expect(momentsToAsk(['AFTER_LOSS', 'PRE_SESSION'], 'FLAT', none)).toEqual({ ask: ['AFTER_LOSS', 'PRE_SESSION'], drop: [] })
    expect(momentsToAsk(['AFTER_LOSS'], 'UNKNOWN', none).ask).toEqual(['AFTER_LOSS'])
  })

  it('drops every fresh moment while open, and never asks a dropped one again', () => {
    expect(momentsToAsk(['NO_PLAN_TRADE'], 'OPEN', none)).toEqual({ ask: [], drop: ['NO_PLAN_TRADE'] })
    expect(momentsToAsk(['NO_PLAN_TRADE'], 'FLAT', { ...none, dropped: new Set(['NO_PLAN_TRADE']) })).toEqual({ ask: [], drop: [] })
  })

  it('neither asks nor drops a moment already shown today', () => {
    expect(momentsToAsk(['AFTER_LOSS'], 'OPEN', { ...none, shownToday: new Set(['AFTER_LOSS']) })).toEqual({ ask: [], drop: [] })
  })
})

describe('tipEventsOf — the card each moment belongs to', () => {
  const trade = (clock: string, ticket: string | null, plan: string | null, extra = {}) =>
    makeTradeCard(ACCOUNT, { day: DAY, occurred_at: at(clock), mt5_ticket: ticket, from_plan_card_id: plan, ...extra })
  const result = (clock: string, of: string | null, net: number) =>
    makeResultCard(ACCOUNT, { day: DAY, occurred_at: at(clock), settles_card_id: of, profit_minor: Math.max(net, 0), loss_minor: Math.max(-net, 0) })
  const PLAN = '33333333-0000-4000-8000-000000000001'

  it('finds the first and second losses, once per trade, in the day’s order', () => {
    const one = trade('10:00', 'POSITION:1', null)
    const two = trade('11:00', 'POSITION:2', PLAN)
    const partialA = result('10:20', one.id, -100)
    const partialB = result('10:30', one.id, -50)
    const second = result('11:30', two.id, -70)
    expect(tipEventsOf([second, partialB, two, partialA, one])).toEqual({ AFTER_LOSS: partialA.id, SECOND_LOSS_TODAY: second.id, PLANNED_WIN: null, NO_PLAN_TRADE: one.id })
  })

  it('finds a planned win only on a trade of the day from a plan with no mistake tag', () => {
    const planned = trade('10:00', 'POSITION:1', PLAN)
    const tagged = trade('09:00', 'POSITION:2', PLAN, { mistake_tags: ['CHASED'] })
    const winTagged = result('09:30', tagged.id, 80)
    const win = result('10:30', planned.id, 120)
    const orphan = result('08:00', '44444444-0000-4000-8000-000000000001', 50)
    expect(tipEventsOf([orphan, tagged, winTagged, planned, win]).PLANNED_WIN).toBe(win.id)
  })

  it('reads a typed trade as no fill, and a binned card as not there', () => {
    const typed = trade('10:00', null, null)
    const binned = { ...result('10:30', typed.id, -10), deleted_at: at('10:40') }
    expect(tipEventsOf([typed, binned])).toEqual(NO_TIP_EVENTS)
  })

  it('names no kind — a note is no moment', () => {
    expect(tipEventsOf([makeCardOfKind(ACCOUNT, CARD_KINDS.NOTE, { day: DAY })])).toEqual(NO_TIP_EVENTS)
  })
})
