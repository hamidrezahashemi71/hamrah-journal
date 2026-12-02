import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { DayMoodsView } from '../../shared/schemas/day-mood.ts'
import { localDay } from '../../shared/time.ts'
import { createAccount, deleteAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { listAllDayMoods } from '../repository/day-moods.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { dayMoodRoutes } from './day-mood-routes.ts'

/**
 * **«حال و هوا» over http** (FIELD-1F, D-612, D-613). The broker's clock is UTC+3 and his is Tehran's, UTC+3:30, so at
 * 20:45 UTC the broker is still on the 14th while his own day is the 15th — the context's own test, and its rule.
 */
const LOGIN = 96_938
const BROKER_LATE = new Date('2026-10-14T20:45:00Z')

let temp: TempDb
let instant: Date

beforeEach(() => {
  temp = makeTempDb()
  instant = BROKER_LATE
})
afterEach(() => { temp.cleanup() })

const routes = () => dayMoodRoutes({ db: temp.db, now: () => instant, newId: () => crypto.randomUUID() })
const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

function measuredAccount(): string {
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
  recordOffset(temp.db, { account_id: account.id, login: LOGIN, broker_day: '2026-10-10', offset_minutes: 180, measured_at: '2026-10-10T12:00:00+03:30' })
  return account.id
}

const read = async (id: string, day: string): Promise<DayMoodsView> => (await (await routes().request(`/accounts/${id}/days/${day}`)).json()) as DayMoodsView
const set = async (id: string, body: unknown, day = '2026-10-14'): Promise<Response> => routes().request(`/accounts/${id}/days/${day}`, json(body))
const later = (minutes: number): void => { instant = new Date(BROKER_LATE.getTime() + minutes * 60_000) }

describe('setting the day\'s mood', () => {
  it('takes a mood for the current broker day, stamped in UTC by the server, and reads it back', async () => {
    const id = measuredAccount()
    const response = await set(id, { mood: 'CALM', note: 'خواب خوب' })
    expect(response.status).toBe(200)
    const view = (await response.json()) as DayMoodsView
    expect(view.refused).toBeNull()
    expect(view.rows).toEqual([{ id: expect.any(String) as string, account_id: id, broker_day: '2026-10-14', at: '2026-10-14T20:45:00.000Z', mood: 'CALM', note: 'خواب خوب' }])
  })

  it('stores no note as null, never as an empty string', async () => {
    const id = measuredAccount()
    await set(id, { mood: 'TIRED', note: '' })
    expect(listAllDayMoods(temp.db).map((row) => row.note)).toEqual([null])
  })

  it('keeps every change, in the order set — the latest is the day\'s mood', async () => {
    const id = measuredAccount()
    await set(id, { mood: 'CALM', note: '' })
    later(1)
    await set(id, { mood: 'IMPATIENT', note: 'دو ضرر پشت هم' })
    later(2)
    await set(id, { mood: 'CALM', note: '' })
    expect((await read(id, '2026-10-14')).rows.map((row) => row.mood)).toEqual(['CALM', 'IMPATIENT', 'CALM'])
  })

  it('writes nothing for the mood already in force — a new note with it is ignored too (owner\'s answer Q3)', async () => {
    const id = measuredAccount()
    await set(id, { mood: 'GREEDY', note: 'اول' })
    later(1)
    const again = await set(id, { mood: 'GREEDY', note: 'دوم' })
    expect(again.status).toBe(200)
    expect(((await again.json()) as DayMoodsView).rows).toHaveLength(1)
    expect(listAllDayMoods(temp.db).map((row) => row.note)).toEqual(['اول'])
  })

  /**
   * **«حالت الان؟» under a #result is answered by any mood — the one in force included** (UX-9 item 2, the owner's bug
   * of 2026-11-17, his Q4): the answer is a row at its minute, so the line under the result closes. The header's own
   * press keeps the rule above. Pinned first: on HEAD this wrote nothing and the line stayed open.
   */
  it('writes the mood in force again when it answers a result, at its own minute — the header still writes nothing', async () => {
    const id = measuredAccount()
    await set(id, { mood: 'IMPATIENT', note: '' })
    later(5)
    const answered = await set(id, { mood: 'IMPATIENT', note: '', from: 'result' })
    expect(answered.status).toBe(200)
    expect(((await answered.json()) as DayMoodsView).rows.map((row) => [row.mood, row.at])).toEqual([
      ['IMPATIENT', '2026-10-14T20:45:00.000Z'], ['IMPATIENT', '2026-10-14T20:50:00.000Z'],
    ])
    later(6)
    await set(id, { mood: 'IMPATIENT', note: '', from: 'header' })
    expect(listAllDayMoods(temp.db)).toHaveLength(2)
  })

  it('refuses his own day while the broker is still on yesterday, and a past day — and says so on the read', async () => {
    const id = measuredAccount()
    for (const day of ['2026-10-15', '2026-10-13']) {
      const response = await set(id, { mood: 'CALM', note: '' }, day)
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ refused: 'NOT_TODAY' })
    }
    expect(await read(id, '2026-10-13')).toEqual({ day: '2026-10-13', rows: [], refused: 'NOT_TODAY', pauses: [] }) // PAUSE-1: no pause
    expect(listAllDayMoods(temp.db)).toEqual([])
  })

  it('refuses a mood on an account bound to MetaTrader whose clock was never measured', async () => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
    const today = localDay(instant)
    const response = await set(account.id, { mood: 'CALM', note: '' }, today)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ refused: 'NO_CLOCK' })
    expect((await read(account.id, today)).refused).toBe('NO_CLOCK')
  })

  it('takes his own local day for an account bound to no login', async () => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: null }))
    const today = localDay(instant)
    expect((await set(account.id, { mood: 'BORED', note: '' }, today)).status).toBe(200)
    expect((await read(account.id, today)).rows).toHaveLength(1)
  })

  it.each([
    ['a mood that is not one of the eight', { mood: 'HAPPY', note: '' }],
    ['a note of two lines', { mood: 'CALM', note: 'a\nb' }],
    ['a note with a tab', { mood: 'CALM', note: 'a\tb' }],
    ['a note with a line separator', { mood: 'CALM', note: 'a\u2028b' }],
    ['a note with a form feed', { mood: 'CALM', note: 'a\fb' }],
    ['a note with a space at its end', { mood: 'CALM', note: 'a ' }],
    ['a note of 81 characters', { mood: 'CALM', note: 'x'.repeat(81) }],
    ['a note left out', { mood: 'CALM' }],
    ['a stamp of his own', { mood: 'CALM', note: '', at: '2026-10-14T08:00:00Z' }],
  ])('refuses %s and writes nothing', async (_label, body) => {
    const id = measuredAccount()
    expect((await set(id, body)).status).toBe(400)
    expect(listAllDayMoods(temp.db)).toEqual([])
  })

  it('takes a note of exactly 80 characters, an emoji one of them', async () => {
    const id = measuredAccount()
    expect((await set(id, { mood: 'ANGRY', note: `😤${'x'.repeat(79)}` })).status).toBe(200)
  })

  it('answers 404 for an account that does not exist', async () => {
    expect((await routes().request(`/accounts/${testId('acc')}/days/2026-10-14`)).status).toBe(404)
    expect((await set(testId('acc'), { mood: 'CALM', note: '' })).status).toBe(404)
  })

  it('goes with its account', async () => {
    const id = measuredAccount()
    await set(id, { mood: 'CALM', note: '' })
    deleteAccount(temp.db, temp.mediaRoot, id)
    expect(listAllDayMoods(temp.db)).toEqual([])
  })
})
