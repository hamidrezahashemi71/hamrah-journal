import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CEILING_DEFAULTS } from '../../shared/schemas/ceiling-settings.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { VOICE_DEFAULTS } from '../../shared/schemas/voice-settings.ts'
import { createAccount } from '../repository/accounts.ts'
import { getGuardSettings, getVoices, listAllGuardSettings, saveExecRules, saveGuardSettings, saveVoice } from '../repository/guard-settings.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import { mountLive } from './live-routes.ts'

/**
 * **The account's two voices, kept** (DESK-NOTIFY-1, 0084; D-1097): `GET` and `PUT /api/live/accounts/:id/voices`. A press
 * writes its own column and nothing else, so a form's «ذخیره» and a speaker's press never undo each other — the plan's
 * scope-warden condition (a): the forms' read and saves are exactly as they were. A first press on an account with no row
 * creates it with every default.
 *
 * Red-proofed against this file alone: `saveVoice` upserting every form column with the defaults (a day-rules save undone).
 */
let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const NOW = new Date('2026-11-24T15:30:00+03:30')
const AT = '2026-11-24T15:00:00+03:30'

function journal() {
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => NOW })
  mountLive(app, { db: temp.db, now: () => NOW, status: () => ({ state: 'off' }), readNow: () => null })
  const account = createAccount(temp.db, makeAccount())
  const press = (id: string, body: unknown) =>
    app.request(`/api/live/accounts/${id}/voices`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const read = async (id: string): Promise<unknown> => (await app.request(`/api/live/accounts/${id}/voices`)).json()
  const dayRules = (id: string, body: unknown) =>
    app.request(`/api/live/accounts/${id}/day-rules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { account, press, read, dayRules }
}

const RULES = { max_trades_per_day: 2, end_moods: ['GREEDY'], balance_intraday: 0, first_touch_warning: 'تاچ اول — صبر کن', missed_urge_minutes: 30, ...CEILING_DEFAULTS }

describe('the voices’ routes', () => {
  it('reads the defaults — the fill’s sound on, the signals’ notice off — for an account with no row, and writes nothing', async () => {
    const { account, read } = journal()
    expect(await read(account.id)).toEqual(VOICE_DEFAULTS)
    expect(listAllGuardSettings(temp.db)).toEqual([])
  })

  it('a first press creates the row with every default and that one voice', async () => {
    const { account, press } = journal()
    const answer = await press(account.id, { voice: 'fill_sound', on: false })
    expect(answer.status).toBe(200)
    expect(await answer.json()).toEqual({ signal_notice: 0, fill_sound: 0, order_end_sound: 1 })
    expect(getGuardSettings(temp.db, account.id)).toEqual(DEFAULT_GUARD_SETTINGS)
    expect(listAllGuardSettings(temp.db)).toMatchObject([{ account_id: account.id, signal_notice: 0, fill_sound: 0, order_end_sound: 1, stale_plans: 'ASK', updated_at: '2026-11-24T15:30:00+03:30' }])
  })

  it('a first press of the notice leaves the fill’s sound at its DEFAULT — on (data-integrity-reviewer’s note)', async () => {
    const { account, press } = journal()
    expect(await (await press(account.id, { voice: 'signal_notice', on: true })).json()).toEqual({ signal_notice: 1, fill_sound: 1, order_end_sound: 1 })
    expect(getGuardSettings(temp.db, account.id)).toEqual(DEFAULT_GUARD_SETTINGS)
  })

  it('writes its own column only: the other voice and every form column stay as they were', async () => {
    const { account, press } = journal()
    saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, no_stop_seconds: 45, auto_record: 0, executor_enabled: 1 }, AT)
    saveVoice(temp.db, account.id, 'signal_notice', true, AT)
    await press(account.id, { voice: 'fill_sound', on: false })
    expect(getVoices(temp.db, account.id)).toEqual({ signal_notice: 1, fill_sound: 0, order_end_sound: 1 })
    expect(getGuardSettings(temp.db, account.id)).toEqual({ ...DEFAULT_GUARD_SETTINGS, no_stop_seconds: 45, auto_record: 0, executor_enabled: 1 })
  })

  it('a form’s save between a read and a press is not undone by the press, nor the press by a later save', async () => {
    const { account, press, read, dayRules } = journal()
    expect(await read(account.id)).toEqual(VOICE_DEFAULTS)
    expect((await dayRules(account.id, RULES)).status).toBe(200)
    await press(account.id, { voice: 'fill_sound', on: false })
    expect(getGuardSettings(temp.db, account.id)).toMatchObject(RULES)
    expect((await dayRules(account.id, { ...RULES, missed_urge_minutes: 45 })).status).toBe(200)
    saveExecRules(temp.db, account.id, { executor_enabled: 1, plan_lapse_minutes: 90 }, AT)
    saveGuardSettings(temp.db, account.id, { ...getGuardSettings(temp.db, account.id), no_stop_seconds: 30 }, AT)
    expect(getVoices(temp.db, account.id)).toEqual({ signal_notice: 0, fill_sound: 0, order_end_sound: 1 })
    expect(getGuardSettings(temp.db, account.id)).toMatchObject({ ...RULES, missed_urge_minutes: 45, executor_enabled: 1, plan_lapse_minutes: 90, no_stop_seconds: 30 })
  })

  it('the forms’ read never carries a voice', async () => {
    const { account, press } = journal()
    await press(account.id, { voice: 'signal_notice', on: true })
    expect(Object.keys(getGuardSettings(temp.db, account.id))).not.toContain('signal_notice')
    expect(Object.keys(getGuardSettings(temp.db, account.id))).not.toContain('fill_sound')
  })

  it.each([
    ['a voice it does not know', { voice: 'auto_record', on: true }],
    ['a voice named as SQL', { voice: 'fill_sound = 0, executor_enabled', on: true }],
    ['a switch that is no switch', { voice: 'fill_sound', on: 1 }],
    ['a key too many', { voice: 'fill_sound', on: true, executor_enabled: 1 }],
  ])('refuses %s with 400, and writes nothing', async (_name, body) => {
    const { account, press } = journal()
    expect((await press(account.id, body)).status).toBe(400)
    expect(listAllGuardSettings(temp.db)).toEqual([])
  })

  it('answers 404 for an account that is not there, both ways', async () => {
    const { press, read } = journal()
    const ghost = testId('ghost')
    expect((await press(ghost, { voice: 'fill_sound', on: false })).status).toBe(404)
    expect(await read(ghost)).toEqual({ error: 'not found' })
  })
})
