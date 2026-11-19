import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Lesson } from '../../shared/schemas/lesson.ts'
import type { TipCounts, TipsToday } from '../../shared/tips/wire.ts'
import { localDay } from '../../shared/time.ts'
import { dayFacts } from '../domain/day-review/facts.ts'
import { readDayReviewInput } from '../http/day-review-input.ts'
import { TIPS_PATH, tipRoutes, weekStart } from '../http/tip-routes.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { createDayReview } from '../repository/day-reviews.ts'
import { insertImpression, listAllImpressions } from '../repository/lesson-impressions.ts'
import { putBackLesson } from '../repository/lessons.ts'
import { INSTANT, makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { lesson, T2_SOURCE, watching } from '../test-support/tips.ts'
import { createTipMemory, type TipMemory } from './memory.ts'
import { createTipSettingsStore } from './settings-store.ts'

/**
 * **The tips end to end against a real database** (MENTOR-1B): a look of the day shows each moment once, T2 first of
 * all (R2); his answer lands in `lesson_impressions` once, and the day's liked tips read back exactly those; no moment
 * is shown while a position is open — by the guard's count or, when it cannot tell, the journal's — and one dropped
 * then stays dropped; the settings file; «درس‌ها»'s counts.
 */
const NOW = new Date('2026-11-03T08:00:00Z')
const DAY = localDay(NOW)
const at = (clock: string): string => `${DAY}T${clock}:00+03:30`

let temp: TempDb
let app: Hono
let status: GuardStatus
let accountId: string
let memory: TipMemory

beforeEach(() => {
  temp = makeTempDb()
  status = { state: 'off' }
  memory = createTipMemory()
  const store = createTipSettingsStore(temp.dataRoot)
  const deps = { db: temp.db, now: () => NOW, newId: () => crypto.randomUUID(), status: () => status, memory, settings: () => store.read() }
  app = new Hono().route(TIPS_PATH, tipRoutes({ ...deps, store }))
  accountId = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: null })).id
})

afterEach(() => { temp.cleanup() })

const send = (method: string, url: string, body?: unknown) =>
  app.request(`${TIPS_PATH}${url}`, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
const look = async (): Promise<TipsToday> => (await (await send('POST', `/accounts/${accountId}/look`)).json()) as TipsToday
const add = (...lessons: Lesson[]): void => { for (const one of lessons) putBackLesson(temp.db, one) }
const shownLongAgo = (lessonId: string): void => {
  insertImpression(temp.db, {
    id: crypto.randomUUID(), lesson_id: lessonId, account_id: accountId, broker_day: '2026-09-01', slot: 'TOAST', trigger_code: 'ROTATION',
    shown_at: '2026-09-01T10:00:00+03:30', response: null, responded_at: null,
  })
}
function lostTrade(ticket: number, clock: string, plan: string | null = null): { trade: Card; result: Card } {
  const trade = createCard(temp.db, makeTradeCard(accountId, { day: DAY, occurred_at: at(clock), mt5_ticket: `POSITION:${String(ticket)}`, from_plan_card_id: plan }), 'as-recorded')
  const result = createCard(temp.db, makeResultCard(accountId, { day: DAY, occurred_at: at(`${clock.slice(0, 3)}50`), settles_card_id: trade.id, loss_minor: 50_000 }), 'as-recorded')
  return { trade, result }
}

describe('a look of the day', () => {
  it('shows T2 first of all, whatever moment fired, and nothing more of that moment today — rows written once', async () => {
    add(lesson(2, { source_ref: T2_SOURCE }), lesson(5, { triggers: ['AFTER_LOSS'], polarity: 'STRENGTH' }))
    const { result } = lostTrade(1, '10:00')
    const first = await look()
    expect(first.day).toBe(DAY)
    expect(first.tips.map((tip) => [tip.reason, tip.slot, tip.text_fa, tip.card_id])).toEqual([['AFTER_LOSS', 'RESULT_MOOD', 'درس 2', result.id]])
    expect(await look()).toEqual(first)
    expect(listAllImpressions(temp.db)).toHaveLength(1)
  })

  it('places a loss’s tip under its #result, and a moment of no card at the day’s top', async () => {
    add(lesson(1), lesson(5, { triggers: ['AFTER_LOSS'] }), lesson(6, { triggers: ['NO_PLAN_TRADE'] }))
    shownLongAgo(lesson(1).id)
    const { result } = lostTrade(1, '10:00')
    const tips = (await look()).tips
    expect(tips.map((tip) => [tip.reason, tip.slot, tip.card_id])).toEqual([['AFTER_LOSS', 'RESULT_MOOD', result.id], ['NO_PLAN_TRADE', 'TODAY_COMPACT', null]])
  })

  it('answers no day for an account bound to a login whose clock was never measured', async () => {
    accountId = createAccount(temp.db, makeAccount({ name: 'New', mt5_account_number: 1_234 })).id
    expect(await look()).toEqual({ day: null, tips: [], pending: false })
  })
})

describe('the page’s read — a GET that writes nothing (live-trade.spec, terminal.spec)', () => {
  const read = async (query = '?busy=0&theme=dark'): Promise<TipsToday> => (await (await send('GET', `/accounts/${accountId}/today${query}`)).json()) as TipsToday

  it('says a tip is due without writing it; the look writes it; then nothing is due', async () => {
    add(lesson(1), lesson(5, { triggers: ['AFTER_LOSS'] }))
    shownLongAgo(lesson(1).id)
    lostTrade(1, '10:00')
    expect(await read()).toEqual({ day: DAY, tips: [], pending: true })
    expect(await read()).toEqual({ day: DAY, tips: [], pending: true })
    expect(listAllImpressions(temp.db)).toHaveLength(1)
    const looked = await look()
    expect(looked.tips.map((tip) => tip.reason)).toEqual(['AFTER_LOSS'])
    expect(await read()).toEqual({ ...looked, pending: false })
  })

  it('never spends the day-start moment by reading it: PRE_SESSION stays due until the look shows it', async () => {
    add(lesson(1), lesson(3, { pinned: true, polarity: 'STRENGTH' }))
    shownLongAgo(lesson(1).id)
    expect((await read()).pending).toBe(true)
    expect((await read()).pending).toBe(true)
    expect((await look()).tips.map((tip) => [tip.reason, tip.slot, tip.lesson_id])).toEqual([['PRE_SESSION', 'TODAY_TOP', lesson(3).id]])
    expect((await read()).pending).toBe(false)
  })

  it('is not due on a day with no lesson to show — so such a page sends nothing but GETs', async () => {
    lostTrade(1, '10:00')
    expect(await read()).toEqual({ day: DAY, tips: [], pending: false })
    expect(listAllImpressions(temp.db)).toEqual([])
  })

  it('carries the page’s presence: a dialog open holds the window, and the theme it should wear', async () => {
    expect(memory.busyUntilMs()).toBeNull()
    await read('?busy=1&theme=light')
    expect(memory.busyUntilMs()).toBe(NOW.getTime() + 30_000)
    expect(memory.theme()).toBe('light')
    await read('?busy=0&theme=light')
    expect(memory.busyUntilMs()).toBe(NOW.getTime() + 60_000)
    expect((await send('GET', `/accounts/${accountId}/today?busy=2`)).status).toBe(400)
    // «طلوع» (THEME-1, D-1021): a theme of the list is carried, not refused — the window wears it.
    await read('?busy=0&theme=sunrise')
    expect(memory.theme()).toBe('sunrise')
    expect((await send('GET', `/accounts/${accountId}/today?theme=sepia`)).status).toBe(400)
  })
})

describe('his one-press answer (SMB7 item 3)', () => {
  it('lands once in lesson_impressions, and the day’s liked tips are exactly those he liked', async () => {
    add(lesson(1), lesson(5, { triggers: ['AFTER_LOSS'] }), lesson(6, { triggers: ['NO_PLAN_TRADE'] }))
    shownLongAgo(lesson(1).id)
    lostTrade(1, '10:00')
    const [loss, noPlan] = (await look()).tips
    expect((await send('PUT', `/impressions/${loss?.impression_id ?? ''}/response`, { response: 'USEFUL' })).status).toBe(200)
    expect((await send('PUT', `/impressions/${loss?.impression_id ?? ''}/response`, { response: 'NOT_NOW' })).status).toBe(409)
    expect((await send('PUT', `/impressions/${noPlan?.impression_id ?? ''}/response`, { response: 'NOT_NOW' })).status).toBe(200)
    expect((await send('PUT', `/impressions/${crypto.randomUUID()}/response`, { response: 'USEFUL' })).status).toBe(404)
    expect((await send('PUT', `/impressions/${noPlan?.impression_id ?? ''}/response`, { response: 'MAYBE' })).status).toBe(400)

    const after = (await look()).tips
    expect(after.filter((tip) => tip.response === 'USEFUL').map((tip) => tip.impression_id)).toEqual([loss?.impression_id])
    const row = listAllImpressions(temp.db).find((one) => one.id === loss?.impression_id)
    expect(row).toMatchObject({ response: 'USEFUL', responded_at: '2026-11-03T11:30:00+03:30' })
  })
})

describe('a position open (the owner’s override)', () => {
  beforeEach(() => {
    add(lesson(1), lesson(5, { triggers: ['AFTER_LOSS'] }))
    shownLongAgo(lesson(1).id)
    lostTrade(1, '10:00')
  })

  it('shows no moment while the guard counts one open, and the dropped moment stays dropped once flat', async () => {
    status = watching(accountId, 1)
    expect((await look()).tips).toEqual([])
    status = watching(accountId, 0)
    expect((await look()).tips).toEqual([])
    expect(listAllImpressions(temp.db)).toHaveLength(1)
  })

  it('reads an open position from the journal while the guard cannot tell — a filled #trade nothing has settled', async () => {
    createCard(temp.db, makeTradeCard(accountId, { day: DAY, occurred_at: at('11:00'), mt5_ticket: 'POSITION:9' }), 'as-recorded')
    expect((await look()).tips).toEqual([])
  })

  it('shows the moment while flat', async () => {
    status = watching(accountId, 0)
    expect((await look()).tips.map((tip) => tip.reason)).toEqual(['AFTER_LOSS'])
  })
})

describe('a reviewed day’s look — GREEN_DAY_CLOSE (data-integrity-reviewer’s missing test)', () => {
  const REVIEWED = '2026-10-20'
  function reviewed(rSum: number | null): void {
    const facts = dayFacts(readDayReviewInput(temp.db, accountId, REVIEWED))
    const reviewId = crypto.randomUUID()
    createDayReview(temp.db, {
      id: reviewId, account_id: accountId, day: REVIEWED, best: '', mistake: '', tomorrow: '', discipline: null, tomorrow_seen_at: null,
      created_at: INSTANT, updated_at: INSTANT, best_from_draft: 0, mistake_from_draft: 0, tomorrow_from_draft: 0,
    }, { id: crypto.randomUUID(), review_id: reviewId, taken_at: INSTANT, app_commit: null, journal_minor: 0, mt5_minor: 0, facts: { ...facts, trades: { ...facts.trades, r_sum_hundredths: rSum } } })
  }
  const reviewLook = async (): Promise<TipsToday> => (await (await send('POST', `/accounts/${accountId}/days/${REVIEWED}/review-look`)).json()) as TipsToday

  it('shows a green day its tip once, filed on that day — and its gap runs from today, as the week counts it', async () => {
    add(lesson(1), lesson(7, { triggers: ['GREEN_DAY_CLOSE'], polarity: 'STRENGTH', pinned: true }))
    shownLongAgo(lesson(1).id)
    reviewed(150)
    const first = await reviewLook()
    expect(first.tips.map((tip) => [tip.reason, tip.slot, tip.lesson_id])).toEqual([['GREEN_DAY_CLOSE', 'DAY_REVIEW', lesson(7).id]])
    expect(await reviewLook()).toEqual(first)
    expect(listAllImpressions(temp.db).filter((row) => row.broker_day === REVIEWED)).toHaveLength(1)
    // Pinned, so today's first look would offer it at PRE_SESSION — but he saw it today: not again today.
    expect((await look()).tips).toEqual([])
    expect(((await (await send('GET', '/counts')).json()) as TipCounts).week.shown).toBe(1)
  })

  it('shows a red day nothing, a day with no review nothing, and answers 404 for an account that is not there', async () => {
    add(lesson(1), lesson(7, { triggers: ['GREEN_DAY_CLOSE'] }))
    shownLongAgo(lesson(1).id)
    expect((await reviewLook()).tips).toEqual([])
    reviewed(-80)
    expect((await reviewLook()).tips).toEqual([])
    expect((await send('POST', `/accounts/${crypto.randomUUID()}/days/${REVIEWED}/review-look`)).status).toBe(404)
    expect(listAllImpressions(temp.db)).toHaveLength(1)
  })
})

describe('the settings file', () => {
  it('reads the defaults with no file, writes one whole, and refuses a value out of range', async () => {
    expect(await (await send('GET', '/settings')).json()).toEqual({ max_per_day: 3, repeat_gap_days: 7, window_seconds: 30, desktop: true })
    const saved = await send('PUT', '/settings', { max_per_day: 5, repeat_gap_days: 3, window_seconds: 45, desktop: false })
    expect(await saved.json()).toEqual({ max_per_day: 5, repeat_gap_days: 3, window_seconds: 45, desktop: false })
    expect(createTipSettingsStore(temp.dataRoot).read()).toEqual({ max_per_day: 5, repeat_gap_days: 3, window_seconds: 45, desktop: false })
    expect((await send('PUT', '/settings', { max_per_day: 6, repeat_gap_days: 3, window_seconds: 45, desktop: true })).status).toBe(400)
  })

  it('turns every tip off at 0', async () => {
    await send('PUT', '/settings', { max_per_day: 0, repeat_gap_days: 7, window_seconds: 30, desktop: true })
    add(lesson(2, { source_ref: T2_SOURCE }))
    lostTrade(1, '10:00')
    expect((await look()).tips).toEqual([])
  })
})

describe('«درس‌ها»’s counts (R3) and the wait for T2 (R2)', () => {
  it('counts this week’s showings and each lesson’s, and says the journal waits while T2 is not active', async () => {
    add(lesson(2, { source_ref: T2_SOURCE, status: 'DRAFT' }), lesson(5, { triggers: ['AFTER_LOSS'] }))
    const read = async (): Promise<TipCounts> => (await (await send('GET', '/counts')).json()) as TipCounts
    expect(await read()).toEqual({ week: { from: weekStart(DAY), shown: 0, useful: 0, not_now: 0 }, lessons: {}, waiting_for_first: true })
    putBackLesson(temp.db, { ...lesson(2, { source_ref: T2_SOURCE }), id: lesson(9).id })
    expect((await read()).waiting_for_first).toBe(false)
    lostTrade(1, '10:00')
    const [tip] = (await look()).tips
    await send('PUT', `/impressions/${tip?.impression_id ?? ''}/response`, { response: 'USEFUL' })
    expect(await read()).toMatchObject({ week: { shown: 1, useful: 1, not_now: 0 }, lessons: { [lesson(9).id]: { shown: 1, useful: 1 } } })
  })

  it('starts the week on its Monday', () => {
    expect(weekStart('2026-11-03')).toBe('2026-11-02')
    expect(weekStart('2026-11-02')).toBe('2026-11-02')
    expect(weekStart('2026-11-08')).toBe('2026-11-02')
  })
})
