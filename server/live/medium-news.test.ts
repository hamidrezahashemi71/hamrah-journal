import { describe, expect, it } from 'vitest'

import { newsNear } from '../../shared/day-context/weights.ts'
import { activeCurrencies, minutesFromNearestRelease, NEWS_BLOCK_MINUTES, NEWS_WEIGHT_WINDOW_MINUTES, type CalendarEvent, type Importance } from '../../shared/news/calendar.ts'
import { newsAlerts } from '../../shared/news/news-alerts.ts'
import { newsDays, newsOf } from '../../shared/news/news-days.ts'
import { gradeByRule } from '../../shared/plan-build/grade.ts'
import { newsWindowsOf } from '../../shared/prep/news-windows.ts'
import { newsBlocked } from '../signals/rows.ts'

/**
 * **A medium release never blocks, grades, sizes, warns or silences anything** (GREEN-4, the owner's brief; D-985) —
 * one release ten minutes ahead on USD, run through every reader of the calendar that acts on it: R22 and R23, w_news
 * and the plan grade (PLAN-3's «نزدیک خبر», the prep grade's ±30), SIG-A's ±15 block, BRK's distance, a news day
 * (badge, review, day.md, the AI packs, the routine), and the prep card's ±15 windows.
 *
 * Run twice: as HIGH every one of them acts — so this test can fail — and as MEDIUM not one does. Each reader has its
 * own red-proof in its own file; this is the guard that a reader added later cannot skip.
 */
const DAY = '2026-11-06'
const MIDNIGHT = Date.UTC(2026, 10, 6) / 1000
const release = (importance: Importance): CalendarEvent => ({
  value_id: '7001', event_id: '840100001', at_unix: MIDNIGHT + 15 * 3600 + 30 * 60, currency: 'USD', code: 'ism-services-pmi', name: 'ISM Services PMI', importance,
})
const at = MIDNIGHT + 15 * 3600 + 20 * 60 // ten minutes before it

function acts(importance: Importance) {
  const events = [release(importance)]
  const calendar = { written_unix: MIDNIGHT, from_unix: MIDNIGHT - 35 * 86_400, to_unix: MIDNIGHT + 7 * 86_400, events }
  const active = activeCurrencies(events, at, NEWS_WEIGHT_WINDOW_MINUTES)
  const day = newsDays({ calendar, currencies: new Set(['USD']), ignored: new Set(), days: [DAY], offsetMinutes: 180, localIso: (instant) => instant.toISOString() })[DAY]
  if (day === undefined) throw new Error('no news day computed')
  return {
    alerts: newsAlerts({ events, currencies: new Set(['USD']), brokerNow: at, ignored: new Set(), fired: [] }).map((alert) => alert.rule),
    w_news: newsNear('XAUUSD', active).state,
    grade: gradeByRule('WITH', newsNear('XAUUSD', active).state).rule,
    signal_blocked: newsBlocked(calendar, 'XAUUSD', at),
    breakout_minutes: minutesFromNearestRelease(calendar, ['USD'], at),
    news_day: newsOf(day).length,
    prep_windows: newsWindowsOf(day)?.length ?? null,
  }
}

describe('a release, high and medium, through every reader that acts on the calendar', () => {
  it('as HIGH: warns, weighs, grades C, blocks a signal, is the breakout’s nearest, makes a news day and a prep window', () => {
    expect(acts('HIGH')).toEqual({ alerts: ['R22', 'R23'], w_news: 'event', grade: 'C', signal_blocked: 1, breakout_minutes: -10, news_day: 1, prep_windows: 1 })
  })

  it('as MEDIUM: does none of it — the day is still known, with nothing on it that acts', () => {
    expect(acts('MEDIUM')).toEqual({ alerts: [], w_news: 'none', grade: 'A', signal_blocked: 0, breakout_minutes: null, news_day: 0, prep_windows: 0 })
    expect(NEWS_BLOCK_MINUTES).toBe(15)
  })
})
