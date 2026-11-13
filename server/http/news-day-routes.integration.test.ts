import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { CALENDAR_HEADER, CALENDAR_HEADER_V2 } from '../../shared/news/calendar.ts'
import type { NewsDay } from '../../shared/news/news-days.ts'
import { createCalendarSource } from '../live/calendar-source.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { ignoreNews } from '../repository/news-ignores.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { newsDayRoutes } from './news-day-routes.ts'

/**
 * **The news days of an account, read off the recorder's calendar** (WRAP-2 item 2, D-565): the file for the account's
 * login, its instruments' currencies, the releases he set aside, and its measured broker clock.
 * Broker +03:00, his clock Tehran +03:30.
 */
const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
afterAll(() => { process.env.TZ = originalTz })

const LOGIN = 53_196_379
const MIDNIGHT = 1_791_244_800 // the broker's 2026-10-06 00:00, on its own clock
const HOUR = 3_600
const line = (valueId: string, atBroker: number, currency = 'USD', name = 'CPI m/m'): string => `v1,${valueId},840030016,${String(atBroker)},${currency},cpi,${name},end`

let temp: TempDb
let accountId: string
let calendar: string | null
const routes = () => newsDayRoutes({ db: temp.db, calendar: createCalendarSource({ files: { read: (name) => (name === `calendar-${String(LOGIN)}.csv` ? calendar : null) } }) })
const days = async (id: string, from = '2026-10-06', to = '2026-10-07'): Promise<Record<string, NewsDay>> => {
  const response = await routes().request(`/${id}?from=${from}&to=${to}`)
  return ((await response.json()) as { days: Record<string, NewsDay> }).days
}
/** A recorder 1.40 file — v2, every release high-impact; `fileV3` is 1.50's, each line naming its importance (GREEN-4). */
const file = (...lines: string[]): string => fileUnder(CALENDAR_HEADER_V2, lines)
const fileV3 = (...lines: string[]): string => fileUnder(CALENDAR_HEADER, lines)
const fileUnder = (header: string, lines: readonly string[]): string => [`${header},${String(MIDNIGHT + 10 * HOUR)},${String(MIDNIGHT - 35 * 86_400)},${String(MIDNIGHT + 7 * 86_400)}`, ...lines, `#end,${String(lines.length)}`].join(String.fromCharCode(13, 10))

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-06', offset_minutes: 180, measured_at: INSTANT })
  calendar = null
})
afterEach(() => { temp.cleanup() })

describe('GET /api/news-days/:id', () => {
  it('lists each day’s releases on the account’s currencies, at his time, a set-aside one flagged', async () => {
    calendar = file(line('1', MIDNIGHT + 15 * HOUR + 1_800), line('2', MIDNIGHT + 17 * HOUR, 'USD', 'Retail Sales'), line('3', MIDNIGHT + 11 * HOUR, 'JPY'))
    ignoreNews(temp.db, { account_id: accountId, value_id: '2', broker_day: '2026-10-06', created_at: INSTANT })
    const answer = await days(accountId)
    const today = answer['2026-10-06']
    expect(today?.state === 'known' ? today.events.map((event) => [event.name, event.at, event.ignored]) : today).toEqual([
      ['CPI m/m', '2026-10-06T16:00:00+03:30', false],
      ['Retail Sales', '2026-10-06T17:30:00+03:30', true],
    ])
    expect(answer['2026-10-07']).toEqual({ state: 'known', events: [] })
  })

  it('carries each release’s importance from a 1.50 file — a 1.40 one’s are all HIGH (GREEN-4, D-984)', async () => {
    calendar = fileV3(`${line('1', MIDNIGHT + 15 * HOUR + 1_800).slice(0, -4).replace(/^v1,/, 'v2,')},HIGH,end`, `${line('2', MIDNIGHT + 14 * HOUR).slice(0, -4).replace(/^v1,/, 'v2,')},MEDIUM,end`)
    const today = (await days(accountId))['2026-10-06']
    expect(today?.state === 'known' ? today.events.map((event) => [event.value_id, event.importance]) : today).toEqual([['2', 'MEDIUM'], ['1', 'HIGH']])
    calendar = file(line('1', MIDNIGHT + 15 * HOUR + 1_800))
    const older = (await days(accountId))['2026-10-06']
    expect(older?.state === 'known' ? older.events.map((event) => event.importance) : older).toEqual(['HIGH'])
  })

  it('says unknown with no calendar file, and for an account with no measured clock', async () => {
    expect(await days(accountId)).toEqual({ '2026-10-06': { state: 'unknown' }, '2026-10-07': { state: 'unknown' } })
    calendar = file(line('1', MIDNIGHT + 15 * HOUR))
    const unmeasured = createAccount(temp.db, makeAccount({ mt5_account_number: 7_000_001 })).id
    expect((await days(unmeasured))['2026-10-06']).toEqual({ state: 'unknown' })
  })

  it('refuses a backwards range and answers 404 for an account that is not there', async () => {
    expect((await routes().request(`/${accountId}?from=2026-10-07&to=2026-10-06`)).status).toBe(400)
    expect((await routes().request('/00000000-0000-4000-8000-000000000000?from=2026-10-06&to=2026-10-06')).status).toBe(404)
  })
})
