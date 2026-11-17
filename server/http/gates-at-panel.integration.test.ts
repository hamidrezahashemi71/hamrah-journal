import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { firstTouchRow } from '../../client/features/entry-type/firstTouch.ts'
import { gatesAt, type DayGateKey } from '../../shared/day-mood/gates-at.ts'
import type { DayRulesToday } from '../../shared/schemas/day-mood.ts'
import type { EntryType } from '../../shared/schemas/entry-type.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import { listDayMoods } from '../repository/day-moods.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { listUrgeMarks, markMissed } from '../repository/plan-missed.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { dayMoodRoutes } from './day-mood-routes.ts'

/**
 * **`gatesAt` says, of a past instant, what the day said live at it** (STATS-1A, D-894; scope-warden's must-fix): what
 * the real `/today` route stands for — Q1's gate, «پایان روز», the missed-setup urge — and the plan form's «تاچ اول» row
 * (`firstTouchRow`) are recorded live along one broker day, each before the next event exists; afterwards `gatesAt`
 * reads the whole day's history and must name the same keys at every one of those instants. Two readings of "which rows
 * stood" cannot drift apart without this going red. (Until UX-10A the live side was the sizing panel's rows; the panel
 * left the day status, D-1015 — the same facts, read where they are now shown.) The broker is UTC+3; the day is
 * 2026-10-14 there from 21:00Z the evening before.
 */
const LOGIN = 96_440
const DAY = '2026-10-14'
const WORDS = { firstTouch: (text: string) => text }

let temp: TempDb
let instant: Date
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  const created = createAccount(temp.db, makeAccount({ account_type: 'PROP', mt5_account_number: LOGIN }))
  recordOffset(temp.db, { account_id: created.id, login: LOGIN, broker_day: '2026-10-10', offset_minutes: 180, measured_at: '2026-10-10T12:00:00+03:30' })
  accountId = created.id
})
afterEach(() => { temp.cleanup() })

const routes = () => dayMoodRoutes({ db: temp.db, now: () => instant, newId: () => crypto.randomUUID() })
const json = { 'content-type': 'application/json' }
const at = (hhmmss: string): Date => new Date(`${DAY}T${hhmmss}Z`)

async function panelKeys(entryType: EntryType | null): Promise<DayGateKey[]> {
  const today = (await (await routes().request(`/accounts/${accountId}/today`)).json()) as DayRulesToday
  return [
    ...(today.gate === null ? [] : ['Q1' as const]),
    ...(today.day_end === null ? [] : ['DAY_END' as const]),
    ...(today.missed_urge === null ? [] : ['MISSED_URGE' as const]),
    ...(firstTouchRow(entryType, today.first_touch_warning, WORDS) === null ? [] : ['FIRST_TOUCH' as const]),
  ]
}

describe('gatesAt against the day’s live rows', () => {
  it('names the live rows at every instant of a day — before and after each mood, mark and end', async () => {
    const plan = createCard(temp.db, makeCard(accountId, { kind: 'PLAN', day: DAY }), BY_OWNER)
    const said: { at: Date; entry: EntryType | null; keys: DayGateKey[] }[] = []
    const probe = async (...times: string[]): Promise<void> => {
      for (const time of times) {
        instant = at(time)
        for (const entry of [null, 'FIRST_TOUCH', 'SP2L_E1'] as const) said.push({ at: instant, entry, keys: await panelKeys(entry) })
      }
    }
    const event = async (time: string, write: () => unknown): Promise<void> => { instant = at(time); await write() }

    await probe('09:00:00')
    await event('09:30:00', () => routes().request(`/accounts/${accountId}/days/${DAY}`, { method: 'POST', headers: json, body: JSON.stringify({ mood: 'CALM', note: '' }) }))
    await probe('09:30:00', '09:59:59')
    await event('10:00:00', () => markMissed(temp.db, plan.id, { utc: '2026-10-14T10:00:00.000Z', withOffset: '2026-10-14T13:30:00+03:30' }, BY_OWNER))
    await probe('10:00:00', '10:30:00')
    await event('10:40:00', () => routes().request(`/accounts/${accountId}/days/${DAY}`, { method: 'POST', headers: json, body: JSON.stringify({ mood: 'ANGRY', note: '' }) }))
    await probe('10:40:00', '10:59:59', '11:00:00', '11:30:00')
    await event('12:00:00', () => routes().request(`/accounts/${accountId}/day-end`, { method: 'PUT', headers: json, body: JSON.stringify({ ended_by: 'MOOD_GATE', note: '' }) }))
    await probe('12:00:00', '13:00:00')

    const settings = getGuardSettings(temp.db, accountId)
    const history = { moods: listDayMoods(temp.db, accountId, DAY), endMoods: settings.end_moods, dayEndAt: getDayEnd(temp.db, accountId, DAY)?.ended_at ?? null, missedAts: listUrgeMarks(temp.db, accountId), missedUrgeMinutes: settings.missed_urge_minutes }
    const read = said.map((one) => ({ ...one, keys: gatesAt(one.at, { ...history, entryType: one.entry }) }))
    expect(read).toEqual(said)
    // And the day did exercise every row, so the agreement above is not the agreement of empty lists.
    expect(new Set(said.flatMap((one) => one.keys))).toEqual(new Set(['Q1', 'DAY_END', 'MISSED_URGE', 'FIRST_TOUCH']))
  })
})
