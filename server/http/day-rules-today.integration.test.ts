import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { DayRulesToday } from '../../shared/schemas/day-mood.ts'
import { CEILING_DEFAULTS } from '../../shared/schemas/ceiling-settings.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { localDay } from '../../shared/time.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { saveDayRules } from '../repository/guard-settings.ts'
import { markMissed } from '../repository/plan-missed.ts'
import { muteToday } from '../repository/telegram-skips.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { dayMoodRoutes } from './day-mood-routes.ts'

/**
 * **Today's day rules over http** (GREEN-2, D-666): Q1's gate and G8's switch, as the banner, the sizing panel and the
 * veil read them. The broker is UTC+3; at 20:45 UTC it is still the 14th there, and at 21:00 UTC the 15th begins.
 *
 * Red-proofs, each against this file alone: the gate read off the latest mood; the day taken from his own clock
 * instead of the broker's; the balance's default ignoring the account's type — each turned a case below red.
 */
const LOGIN = 96_440
const BROKER_LATE = new Date('2026-10-14T20:45:00Z')

let temp: TempDb
let instant: Date
beforeEach(() => { temp = makeTempDb(); instant = BROKER_LATE })
afterEach(() => { temp.cleanup() })

const routes = () => dayMoodRoutes({ db: temp.db, now: () => instant, newId: () => crypto.randomUUID() })
const today = async (id: string): Promise<DayRulesToday> => (await (await routes().request(`/accounts/${id}/today`)).json()) as DayRulesToday
const setMood = (id: string, mood: string, day = '2026-10-14') =>
  routes().request(`/accounts/${id}/days/${day}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mood, note: '' }) })
/** GREEN-3's three, on a day with no end, no missed plan, and his FIRST_TOUCH words as the defaults give them; PAUSE-1's two. */
const QUIET = { day_end: null, missed_urge: null, first_touch_warning: DEFAULT_GUARD_SETTINGS.first_touch_warning, pause: null, live_orders: 0 } // PAUSE-1: no pause, no order
const later = (minutes: number): void => { instant = new Date(BROKER_LATE.getTime() + minutes * 60_000) }
/** PAUSE-1 (D-1122): the trading day's end on the broker's clock (UTC+3 here) — the broker's midnight after `day`. */
const endOf = (endsAt: string) => ({ trading_day: { ends_at: endsAt, clock: { zone: 'broker', offset_minutes: 180 } } })
const ENDS_14TH = endOf('2026-10-14T21:00:00.000Z')
const ENDS_15TH = endOf('2026-10-15T21:00:00.000Z')

function account(type: 'PROP' | 'LIVE' = 'PROP'): string {
  const created = createAccount(temp.db, makeAccount({ account_type: type, mt5_account_number: LOGIN }))
  recordOffset(temp.db, { account_id: created.id, login: LOGIN, broker_day: '2026-10-10', offset_minutes: 180, measured_at: '2026-10-10T12:00:00+03:30' })
  return created.id
}

describe('GET /accounts/:id/today', () => {
  it('is open on a day with no mood, on the broker’s day', async () => {
    expect(await today(account())).toEqual({ day: '2026-10-14', gate: null, balance_shown: false, ...QUIET, ...ENDS_14TH })
  })

  it('closes on the first of his moods, stays closed after a calm one, and opens again at the broker’s rollover', async () => {
    const id = account()
    await setMood(id, 'CALM')
    later(1)
    await setMood(id, 'GREEDY')
    later(2)
    await setMood(id, 'CALM')
    expect((await today(id)).gate).toEqual({ mood: 'GREEDY', at: '2026-10-14T20:46:00.000Z', silenced: false })
    later(15) // 21:00 UTC — the broker's midnight
    expect(await today(id)).toEqual({ day: '2026-10-15', gate: null, balance_shown: false, ...QUIET, ...ENDS_15TH })
  })

  // UX-8 B1 (D-981): his «ساکت تا پایان روز» on R29's line quiets the banner for that broker day — the gate stays.
  // Red-proof, this file alone: `silenced` answered false always — this case went red.
  it('says the gate is silenced once he muted R29 for its broker day — and not on the next day', async () => {
    const id = account()
    await setMood(id, 'GREEDY')
    muteToday(temp.db, { id: testId('r29'), account_id: id, rule: 'R29', level: 3, subject: '', step: 0, broker_day: '2026-10-14', broker_time: '2026-10-14T23:45:00', day: '2026-10-14', occurred_at: '2026-10-14T20:45:00Z', measured: {} }, INSTANT)
    expect((await today(id)).gate).toEqual({ mood: 'GREEDY', at: '2026-10-14T20:45:00.000Z', silenced: true })
    later(15)
    await setMood(id, 'GREEDY', '2026-10-15')
    expect((await today(id)).gate?.silenced).toBe(false)
  })

  it('reads his own set of moods, and his own balance switch over the account’s type', async () => {
    const id = account('LIVE')
    expect((await today(id)).balance_shown).toBe(true)
    saveDayRules(temp.db, id, { max_trades_per_day: null, end_moods: ['TIRED'], balance_intraday: 0, first_touch_warning: 'x', missed_urge_minutes: 60, ...CEILING_DEFAULTS }, INSTANT)
    await setMood(id, 'GREEDY')
    expect(await today(id)).toEqual({ day: '2026-10-14', gate: null, balance_shown: false, ...QUIET, ...ENDS_14TH, first_touch_warning: 'x' })
    later(1)
    await setMood(id, 'TIRED')
    expect((await today(id)).gate).toMatchObject({ mood: 'TIRED' })
  })

  it('names no day for a login whose clock was never measured, and writes nothing', async () => {
    const id = createAccount(temp.db, makeAccount({ account_type: 'LIVE', mt5_account_number: LOGIN })).id
    expect(await today(id)).toEqual({ day: null, gate: null, balance_shown: true, ...QUIET, trading_day: null })
  })

  // PAUSE-1 (D-1122): the day and its end are ONE function's answer (`dayEdgeOf`) — the popover shuts a choice past the end.
  // Red-proofs, this file alone: the end read a minute late; the clock said as his own on a broker account.
  it('names the trading day and its end together — a minute before the broker’s midnight and at it', async () => {
    const id = account()
    instant = new Date('2026-10-14T20:59:59.999Z')
    expect(await today(id)).toMatchObject({ day: '2026-10-14', ...ENDS_14TH })
    instant = new Date('2026-10-14T21:00:00.000Z')
    expect(await today(id)).toMatchObject({ day: '2026-10-15', ...ENDS_15TH })
  })

  it('names an account bound to no login by his own day and his own midnight', async () => {
    const id = createAccount(temp.db, makeAccount({ mt5_account_number: null })).id
    const answer = await today(id)
    const midnight = new Date(instant.getFullYear(), instant.getMonth(), instant.getDate() + 1).toISOString()
    expect(answer.day).toBe(localDay(instant))
    expect(answer.trading_day).toEqual({ ends_at: midnight, clock: { zone: 'local' } })
  })

  it('answers 404 for an account that is not there', async () => {
    expect((await routes().request(`/accounts/${testId('ghost')}/today`)).status).toBe(404)
  })
})

describe('«پایان روز» and the missed-setup urge (GREEN-3)', () => {
  const endDay = (id: string, body: unknown) =>
    routes().request(`/accounts/${id}/day-end`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const takeBack = (id: string) => routes().request(`/accounts/${id}/day-end`, { method: 'DELETE' })

  it('ends the broker day with his reason and line, keeps the first reason on a second press, and clears at the rollover', async () => {
    const id = account()
    expect((await endDay(id, { ended_by: 'TWO_TRADES', note: 'دو اجرای تمیز' })).status).toBe(200)
    later(1)
    await endDay(id, { ended_by: 'MANUAL', note: '' })
    expect((await today(id)).day_end).toEqual({ ended_by: 'TWO_TRADES', at: '2026-10-14T20:45:00.000Z', note: 'دو اجرای تمیز' })
    later(15) // 21:00 UTC — the broker's midnight
    expect(await today(id)).toEqual({ day: '2026-10-15', gate: null, balance_shown: false, ...QUIET, ...ENDS_15TH })
  })

  // PAUSE-1 Q1 = B (his ruling of 2026-11-25 17:27; D-1123 amends D-683): the stop is final for the day — the route that took
  // it back is gone, by his word. Red-proof, this file alone: the DELETE route put back — this case went red.
  it('cannot be taken back: no route answers, and the day stays ended', async () => {
    const id = account()
    await endDay(id, { ended_by: 'MOOD_GATE', note: '' })
    expect((await takeBack(id)).status).toBe(404)
    expect((await today(id)).day_end).toMatchObject({ ended_by: 'MOOD_GATE' })
  })

  it('refuses an unknown reason, a note of two lines, and a login with no measured clock', async () => {
    const id = account()
    expect((await endDay(id, { ended_by: 'BORED', note: '' })).status).toBe(400)
    expect((await endDay(id, { ended_by: 'TIME', note: ['a', 'b'].join(String.fromCharCode(10)) })).status).toBe(400)
    const unclocked = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN + 1 })).id
    expect((await endDay(unclocked, { ended_by: 'TIME', note: '' })).status).toBe(409)
  })

  it('asks «حس جبران؟» for his window after the latest missed plan, and not after it', async () => {
    const id = account()
    const plan = createCard(temp.db, makeCard(id, { kind: 'PLAN' }), BY_OWNER)
    markMissed(temp.db, plan.id, { utc: '2026-10-14T20:45:00.000Z', withOffset: '2026-10-15T00:15:00+03:30' }, BY_OWNER)
    later(59)
    expect((await today(id)).missed_urge).toEqual({ at: '2026-10-14T20:45:00.000Z' })
    later(60)
    expect((await today(id)).missed_urge).toBeNull()
  })
})

