import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { DayRulesToday } from '../../shared/schemas/day-mood.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { saveDayRules } from '../repository/guard-settings.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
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
const later = (minutes: number): void => { instant = new Date(BROKER_LATE.getTime() + minutes * 60_000) }

function account(type: 'PROP' | 'LIVE' = 'PROP'): string {
  const created = createAccount(temp.db, makeAccount({ account_type: type, mt5_account_number: LOGIN }))
  recordOffset(temp.db, { account_id: created.id, login: LOGIN, broker_day: '2026-10-10', offset_minutes: 180, measured_at: '2026-10-10T12:00:00+03:30' })
  return created.id
}

describe('GET /accounts/:id/today', () => {
  it('is open on a day with no mood, on the broker’s day', async () => {
    expect(await today(account())).toEqual({ day: '2026-10-14', gate: null, balance_shown: false })
  })

  it('closes on the first of his moods, stays closed after a calm one, and opens again at the broker’s rollover', async () => {
    const id = account()
    await setMood(id, 'CALM')
    later(1)
    await setMood(id, 'GREEDY')
    later(2)
    await setMood(id, 'CALM')
    expect((await today(id)).gate).toEqual({ mood: 'GREEDY', at: '2026-10-14T20:46:00.000Z' })
    later(15) // 21:00 UTC — the broker's midnight
    expect(await today(id)).toEqual({ day: '2026-10-15', gate: null, balance_shown: false })
  })

  it('reads his own set of moods, and his own balance switch over the account’s type', async () => {
    const id = account('LIVE')
    expect((await today(id)).balance_shown).toBe(true)
    saveDayRules(temp.db, id, { max_trades_per_day: null, end_moods: ['TIRED'], balance_intraday: 0 }, INSTANT)
    await setMood(id, 'GREEDY')
    expect(await today(id)).toEqual({ day: '2026-10-14', gate: null, balance_shown: false })
    later(1)
    await setMood(id, 'TIRED')
    expect((await today(id)).gate).toMatchObject({ mood: 'TIRED' })
  })

  it('names no day for a login whose clock was never measured, and writes nothing', async () => {
    const id = createAccount(temp.db, makeAccount({ account_type: 'LIVE', mt5_account_number: LOGIN })).id
    expect(await today(id)).toEqual({ day: null, gate: null, balance_shown: true })
  })

  it('answers 404 for an account that is not there', async () => {
    expect((await routes().request(`/accounts/${testId('ghost')}/today`)).status).toBe(404)
  })
})
