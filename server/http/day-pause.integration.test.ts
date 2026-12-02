import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { dayEndMs } from '../../shared/day-pause/rule.ts'
import type { DayMoodsView, DayRulesToday } from '../../shared/schemas/day-mood.ts'
import type { DayPause } from '../../shared/schemas/day-pause.ts'
import { createAccount, getAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import { addPause, listAllPauses } from '../repository/day-pauses.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { dayEdgeOf, headerCallDay } from './account-broker-day.ts'
import { dayMoodRoutes } from './day-mood-routes.ts'

/**
 * **«مکث» over http** (PAUSE-1, D-1119; plan §6.2 I1–I4): `PUT …/day-pause` sets one by his choice, `DELETE …/day-pause` ends
 * the one in force, `PUT …/day-end` ends it in its own transaction and instant, and `today` says which is in force. On his own
 * clock: the broker is UTC+2, so 12:00Z is 14:00 broker on 2026-12-02 and the trading day ends at 22:00Z (01:30 Tehran).
 */
const LOGIN = 53_270_668
const NOON = new Date('2026-12-02T12:00:00.000Z') // 14:00 broker

let temp: TempDb
let instant: Date
let serial: number
beforeEach(() => { temp = makeTempDb(); instant = NOON; serial = 0 })
afterEach(() => { temp.cleanup() })

const routes = () => dayMoodRoutes({ db: temp.db, now: () => instant, newId: () => { serial += 1; return `00000000-0000-4000-8000-${String(serial).padStart(12, '0')}` } })
const json = (body: unknown): RequestInit => ({ headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const pause = (id: string, choice: unknown) => routes().request(`/accounts/${id}/day-pause`, { method: 'PUT', ...json(choice) })
const resume = (id: string) => routes().request(`/accounts/${id}/day-pause`, { method: 'DELETE' })
const endDay = (id: string) => routes().request(`/accounts/${id}/day-end`, { method: 'PUT', ...json({ ended_by: 'MANUAL', note: '' }) })
const today = async (id: string): Promise<DayRulesToday> => (await (await routes().request(`/accounts/${id}/today`)).json()) as DayRulesToday
const at = (iso: string): void => { instant = new Date(iso) }

function account(measured = true): string {
  const created = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
  if (measured) recordOffset(temp.db, { account_id: created.id, login: LOGIN, broker_day: '2026-12-01', offset_minutes: 120, measured_at: '2026-12-01T12:00:00+03:30' })
  return created.id
}

describe('I1 — PUT …/day-pause: each choice writes the row the rule says', () => {
  it('«تا خودم ادامه دهم» — UNTIL_RESUMED, its planned end the trading day\'s end', async () => {
    const id = account()
    const response = await pause(id, { until: 'resumed' })
    expect(response.status).toBe(201)
    const row = (await response.json()) as DayPause
    expect(row).toEqual({ id: expect.any(String) as string, account_id: id, broker_day: '2026-12-02', paused_at: '2026-12-02T12:00:00.000Z', span: 'UNTIL_RESUMED', ends_at: '2026-12-02T22:00:00.000Z', ended_at: null, ended_by: null })
    expect(listAllPauses(temp.db)).toEqual([row])
  })

  it('15 / 30 / 60 minutes and «تا ساعت …» — TIMED, at the end he chose', async () => {
    const id = account()
    expect(await (await pause(id, { until: 'minutes', minutes: 15 })).json()).toMatchObject({ span: 'TIMED', ends_at: '2026-12-02T12:15:00.000Z' })
    at('2026-12-02T12:20:00.000Z')
    expect(await (await pause(id, { until: 'broker_minute', minute: 14 * 60 + 45 })).json()).toMatchObject({ span: 'TIMED', paused_at: '2026-12-02T12:20:00.000Z', ends_at: '2026-12-02T12:45:00.000Z' })
    expect(listAllPauses(temp.db)).toHaveLength(2)
  })

  it('an account bound to no login pauses on his own clock — its own day, to his own midnight', async () => {
    const id = createAccount(temp.db, makeAccount({ mt5_account_number: null })).id
    const row = (await (await pause(id, { until: 'resumed' })).json()) as DayPause
    const local = new Date(instant.getFullYear(), instant.getMonth(), instant.getDate() + 1)
    expect(row.ends_at).toBe(local.toISOString())
  })

  it.each([
    ['NO_CLOCK — a login whose clock was never measured', () => account(false), { until: 'resumed' }],
    ['NOT_LATER — «تا ساعت» not after now', () => account(), { until: 'broker_minute', minute: 14 * 60 }],
    ['PAST_DAY_END — 60 minutes at 23:30 broker', () => { at('2026-12-02T21:30:00.000Z'); return account() }, { until: 'minutes', minutes: 60 }],
  ])('refuses, writing nothing: %s', async (name, make, choice) => {
    const id = make()
    const response = await pause(id, choice)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ refused: name.split(' ')[0] })
    expect(listAllPauses(temp.db)).toEqual([])
  })

  it('DAY_ENDED — a day he ended takes no pause', async () => {
    const id = account()
    expect((await endDay(id)).status).toBe(200)
    const response = await pause(id, { until: 'resumed' })
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ refused: 'DAY_ENDED' })
    expect(listAllPauses(temp.db)).toEqual([])
  })

  it('PAUSED — while one is in force, answered with it', async () => {
    const id = account()
    const first = (await (await pause(id, { until: 'minutes', minutes: 30 })).json()) as DayPause
    at('2026-12-02T12:10:00.000Z')
    const response = await pause(id, { until: 'resumed' })
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ refused: 'PAUSED', pause: first })
    expect(listAllPauses(temp.db)).toEqual([first])
  })

  it('a clock stepped back over a stored pause: the table\'s refusal, answered PAUSED — never a 500', async () => {
    const id = account()
    const stored = (await (await pause(id, { until: 'minutes', minutes: 30 })).json()) as DayPause
    at('2026-12-02T11:50:00.000Z') // ten minutes back: the pause in force is in its future
    const response = await pause(id, { until: 'minutes', minutes: 15 })
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ refused: 'PAUSED', pause: stored })
    expect(listAllPauses(temp.db)).toEqual([stored])
  })

  it('400 for a choice the popover never offers; 404 for no account', async () => {
    const id = account()
    expect((await pause(id, { until: 'minutes', minutes: 20 })).status).toBe(400)
    expect((await pause(id, { until: 'broker_minute', minute: 1440 })).status).toBe(400)
    expect((await pause('00000000-0000-4000-8000-00000000ffff', { until: 'resumed' })).status).toBe(404)
    expect(listAllPauses(temp.db)).toEqual([])
  })
})

describe('I2 — DELETE …/day-pause: his play', () => {
  it('ends the pause in force now (OWNER); a second press, or one after its time, is NOT_PAUSED and writes nothing', async () => {
    const id = account()
    await pause(id, { until: 'minutes', minutes: 30 })
    at('2026-12-02T12:10:00.000Z')
    expect((await resume(id)).status).toBe(204)
    expect(listAllPauses(temp.db)).toMatchObject([{ ended_at: '2026-12-02T12:10:00.000Z', ended_by: 'OWNER' }])
    const second = await resume(id)
    expect(second.status).toBe(409)
    expect(await second.json()).toEqual({ refused: 'NOT_PAUSED' })

    at('2026-12-02T12:20:00.000Z')
    await pause(id, { until: 'minutes', minutes: 15 })
    at('2026-12-02T12:35:00.000Z') // its time has passed
    const late = await resume(id)
    expect(late.status).toBe(409)
    expect(listAllPauses(temp.db)[1]).toMatchObject({ ended_at: null, ended_by: null })
  })
})

describe('I3 — the stop while paused', () => {
  it('writes the day\'s end and ends the pause at the same instant (DAY_END), in one transaction', async () => {
    const id = account()
    await pause(id, { until: 'resumed' })
    at('2026-12-02T12:12:00.000Z')
    expect((await endDay(id)).status).toBe(200)
    expect(getDayEnd(temp.db, id, '2026-12-02')?.ended_at).toBe('2026-12-02T12:12:00.000Z')
    expect(listAllPauses(temp.db)).toMatchObject([{ ended_at: '2026-12-02T12:12:00.000Z', ended_by: 'DAY_END' }])
  })

  it('a second press answers the end already there and writes nothing — a pause set since (on a stepped-back clock) is untouched', async () => {
    const id = account()
    at('2026-12-02T12:30:00.000Z')
    expect((await endDay(id)).status).toBe(200)
    // A pause the route would refuse today (DAY_ENDED), put in as a restore would: it begins after the stop.
    addPause(temp.db, { id: '00000000-0000-4000-8000-0000000000a1', account_id: id, broker_day: '2026-12-02', paused_at: '2026-12-02T12:40:00.000Z', span: 'TIMED', ends_at: '2026-12-02T13:00:00.000Z', ended_at: null, ended_by: null })
    at('2026-12-02T12:45:00.000Z')
    expect((await endDay(id)).status).toBe(200)
    expect(getDayEnd(temp.db, id, '2026-12-02')?.ended_at).toBe('2026-12-02T12:30:00.000Z')
    expect(listAllPauses(temp.db)).toMatchObject([{ ended_at: null, ended_by: null }])
  })

  it('a stop on a clock stepped back behind his play: the day\'s end is written, and the pause keeps the end his play gave it', async () => {
    const id = account()
    await pause(id, { until: 'minutes', minutes: 60 })
    at('2026-12-02T12:10:00.000Z')
    expect((await resume(id)).status).toBe(204)
    at('2026-12-02T12:08:00.000Z') // two minutes back: the pause reads in force, its end already written
    expect((await endDay(id)).status).toBe(200)
    expect(getDayEnd(temp.db, id, '2026-12-02')?.ended_at).toBe('2026-12-02T12:08:00.000Z')
    expect(listAllPauses(temp.db)).toMatchObject([{ ended_at: '2026-12-02T12:10:00.000Z', ended_by: 'OWNER' }])
  })

  it('all or nothing: a day\'s end that fails leaves the pause in force; a pause that cannot be ended leaves no day\'s end', async () => {
    const id = account()
    await pause(id, { until: 'resumed' })
    at('2026-12-02T12:05:00.000Z')
    temp.db.exec("CREATE TEMP TRIGGER refuse_the_end BEFORE INSERT ON day_ends BEGIN SELECT RAISE(ABORT, 'the test refuses the end'); END")
    expect((await endDay(id)).status).toBe(500)
    expect(listAllPauses(temp.db)).toMatchObject([{ ended_at: null }])
    temp.db.exec('DROP TRIGGER refuse_the_end')
    temp.db.exec("CREATE TEMP TRIGGER refuse_the_pause BEFORE UPDATE ON day_pauses BEGIN SELECT RAISE(ABORT, 'the test refuses the pause'); END")
    expect((await endDay(id)).status).toBe(500)
    expect(getDayEnd(temp.db, id, '2026-12-02')).toBeNull()
    temp.db.exec('DROP TRIGGER refuse_the_pause')
    expect((await endDay(id)).status).toBe(200)
    expect(listAllPauses(temp.db)).toMatchObject([{ ended_at: '2026-12-02T12:05:00.000Z', ended_by: 'DAY_END' }])
  })
})

describe('I4 — today says which pause is in force', () => {
  it('the pause in force, then none once its time has passed — with nothing written', async () => {
    const id = account()
    expect((await today(id)).pause).toBeNull()
    const row = (await (await pause(id, { until: 'minutes', minutes: 15 })).json()) as DayPause
    at('2026-12-02T12:14:59.999Z')
    expect((await today(id)).pause).toEqual(row)
    at('2026-12-02T12:15:00.000Z')
    expect((await today(id)).pause).toBeNull()
    expect(listAllPauses(temp.db)).toEqual([row])
  })

  it('no orders: live_orders is 0 (E-6\'s own set is pinned in executor.integration.test.ts)', async () => {
    expect((await today(account())).live_orders).toBe(0)
  })
})

describe('dayEdgeOf — one function names a pause’s day and its end, agreeing with the header’s', () => {
  const edgeAt = (id: string, iso: string) => {
    const owner = getAccount(temp.db, id)
    if (owner === null) throw new Error('no account')
    const edge = dayEdgeOf(temp.db, owner, new Date(iso))
    expect(edge?.day ?? null).toBe(headerCallDay(temp.db, owner, new Date(iso)))
    return edge === null ? null : { day: edge.day, end: new Date(dayEndMs(edge)).toISOString() }
  }

  it('a login account: the day and its end move together at the broker’s midnight — 01:30 Tehran at offset 120', () => {
    const id = account()
    expect(edgeAt(id, '2026-12-02T12:00:00.000Z')).toEqual({ day: '2026-12-02', end: '2026-12-02T22:00:00.000Z' })
    expect(edgeAt(id, '2026-12-02T21:59:59.999Z')).toEqual({ day: '2026-12-02', end: '2026-12-02T22:00:00.000Z' })
    expect(edgeAt(id, '2026-12-02T22:00:00.000Z')).toEqual({ day: '2026-12-03', end: '2026-12-03T22:00:00.000Z' })
  })

  it('no measured clock: none, as the header has none; no login: his own day to his own midnight', () => {
    expect(edgeAt(account(false), '2026-12-02T12:00:00.000Z')).toBeNull()
    const local = createAccount(temp.db, makeAccount({ mt5_account_number: null })).id
    const noon = new Date(2026, 11, 2, 12)
    expect(edgeAt(local, noon.toISOString())).toEqual({ day: '2026-12-02', end: new Date(2026, 11, 3).toISOString() })
    // Between his midnight and 03:30 Tehran the UTC day is still yesterday — his own day is today (rule 3).
    expect(edgeAt(local, new Date(2026, 11, 3, 1, 0).toISOString())).toEqual({ day: '2026-12-03', end: new Date(2026, 11, 4).toISOString() })
  })
})

/**
 * **I10 — the record shown** (PAUSE-1 §2.8, D-1125): the day-mood view of a day carries the account's pauses whose span meets
 * HIS calendar day or the days either side (`localDaySpan(day, 1)`, by instants) — what «در مکث باز شد» reads, for a card's
 * `occurred_at` may lie past its day (data-integrity-reviewer, 2026-12-02, MINOR 2: the New York close written after his
 * midnight, inside a pause that began after it). One of another account, or two days off, in none. Red-proofs, this file alone:
 * the span read in UTC; the span not widened (the pause after midnight missing from the day before).
 */
describe('I10 — the day-mood view carries the pauses that meet his day', () => {
  it('lists those that meet the day and the days either side by instants, in the order they began', async () => {
    const id = account()
    const other = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN + 1 })).id
    // His midnights, built here on the platform's own clock — never by the function under test (a GREEN red-proof found it so).
    const from = new Date(2026, 11, 2).toISOString()
    const to = new Date(2026, 11, 3).toISOString()
    const iso = (base: string, minutes: number): string => new Date(Date.parse(base) + minutes * 60_000).toISOString()
    const row = (account_id: string, broker_day: string, start: string, end: string): DayPause =>
      addPause(temp.db, { id: crypto.randomUUID(), account_id, broker_day, paused_at: start, span: 'TIMED', ends_at: end, ended_at: null, ended_by: null })
    row(id, '2026-11-30', iso(from, -2 * 1440 + 600), iso(from, -2 * 1440 + 630)) // two days before
    const inside = row(id, '2026-12-02', iso(from, 600), iso(from, 630))
    const across = row(id, '2026-12-02', iso(to, -30), iso(to, 30)) // across his midnight
    const afterMidnight = row(id, '2026-12-03', iso(to, 40), iso(to, 70)) // the New York close's hour, after his midnight
    row(other, '2026-12-02', iso(from, 620), iso(from, 640)) // another account's
    const view = async (day: string): Promise<DayMoodsView> => (await (await routes().request(`/accounts/${id}/days/${day}`)).json()) as DayMoodsView
    expect((await view('2026-12-02')).pauses).toEqual([inside, across, afterMidnight])
    expect((await view('2026-12-04')).pauses).toEqual([across, afterMidnight])
    expect((await view('2026-11-28')).pauses).toEqual([])
  })
})
