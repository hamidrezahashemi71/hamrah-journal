import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordAlert } from '../repository/alert-events.ts'
import { openPush } from '../repository/alert-pushes.ts'
import { listAllGuardSettings } from '../repository/guard-settings.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import { mountLive } from './live-routes.ts'

/**
 * **The live guard's routes** (5L-A): the alerts of a day beside what the guard is doing, and its thresholds. Mounted
 * the way `main.ts` mounts them. They read the journal's own rows and a status handed in — never MetaTrader.
 */

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const NOW = new Date('2026-10-12T12:30:00+03:30')

function journal(status: GuardStatus = { state: 'off' }) {
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => NOW })
  mountLive(app, { db: temp.db, now: () => NOW, status: () => status })
  const account = createAccount(temp.db, makeAccount())
  const fire = (overrides: Partial<AlertEvent>): AlertEvent => {
    const alert: AlertEvent = {
      id: testId('alert'), account_id: account.id, rule: 'R3', level: 2, subject: 'POSITION:386788801', step: 0,
      broker_day: '2026-10-12', broker_time: '2026-10-12T11:46:38', day: '2026-10-12', occurred_at: '2026-10-12T12:16:38+03:30',
      measured: { symbol: 'XAUUSD', seconds_without_stop: 60 }, ...overrides,
    }
    recordAlert(temp.db, alert)
    return alert
  }
  const put = (id: string, body: unknown) =>
    app.request(`/api/live/accounts/${id}/guard-settings`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { app, account, fire, put }
}

describe('GET /api/live/accounts/:id/alerts', () => {
  it('answers the day’s alerts oldest first, beside what the guard is doing', async () => {
    const watching: GuardStatus = {
      state: 'watching', account_id: 'someone', login: 53_196_379, at: '2026-10-12T12:30:00+03:30', broker_day: '2026-10-12',
      unavailable: ['R8'], unpriced: ['US500'], scale_differs: [], no_recorder: ['R16'], day_pnl_minor: -10_050, balance_at_day_start_minor: 1_005_000, reader: 'silent', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
      budget: {
        budget_minor: 20_100, halved: false, used: { state: 'known', open_risk_minor: 5_035, used_minor: 15_085 },
        lock: { state: 'waiting', trigger_minor: 20_100, level_minor: 10_050, secured: { state: 'known', secured_minor: -15_085 } },
      },
      sizing: { per_trade_minor: 10_050, rr_min_hundredths: 200, max_adds: 2, pyramids: [], lock_stops: null, commissions: {} },
      prop: null,
    }
    const { app, account, fire } = journal(watching)
    const later = fire({ step: 1, occurred_at: '2026-10-12T12:17:38+03:30' })
    const first = fire({})
    const yesterday = fire({ day: '2026-10-11', broker_day: '2026-10-11' })
    // The first one could not go out; yesterday's push is yesterday's.
    const unsent = { alert_id: first.id, state: 'unsent' as const, line_id: null, error_code: -2, updated_at: '2026-10-12T12:27:00+03:30' }
    openPush(temp.db, unsent)
    openPush(temp.db, { ...unsent, alert_id: yesterday.id })
    const answer = await app.request(`/api/live/accounts/${account.id}/alerts?day=2026-10-12`)
    expect(answer.status).toBe(200)
    expect(await answer.json()).toEqual({ alerts: [first, later], pushes: [unsent], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard: watching })
  })

  it('answers no alerts and the guard’s state for a quiet day', async () => {
    const { app, account } = journal({ state: 'absent', reason: 'terminal' })
    const answer = await app.request(`/api/live/accounts/${account.id}/alerts?day=2026-10-12`)
    expect(await answer.json()).toEqual({ alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard: { state: 'absent', reason: 'terminal' } })
  })

  it('never answers another account’s alerts', async () => {
    const { app, fire } = journal()
    fire({})
    const other = createAccount(temp.db, makeAccount())
    const answer = await app.request(`/api/live/accounts/${other.id}/alerts?day=2026-10-12`)
    expect(await answer.json()).toMatchObject({ alerts: [], pushes: [] })
  })

  it('refuses a day that is not one, and an account that is not there', async () => {
    const { app, account } = journal()
    expect((await app.request(`/api/live/accounts/${account.id}/alerts?day=12-10-2026`)).status).toBe(400)
    expect((await app.request(`/api/live/accounts/${account.id}/alerts`)).status).toBe(400)
    expect((await app.request(`/api/live/accounts/${testId('ghost')}/alerts?day=2026-10-12`)).status).toBe(404)
  })
})

describe('the guard’s thresholds', () => {
  it('reads his current rules for an account that never saved any, and writes nothing by reading', async () => {
    const { app, account } = journal()
    expect(await (await app.request(`/api/live/accounts/${account.id}/guard-settings`)).json()).toEqual(DEFAULT_GUARD_SETTINGS)
    expect(listAllGuardSettings(temp.db)).toEqual([])
  })

  it('saves the whole set, a null as off, stamped with the instant of the save', async () => {
    const { app, account, put } = journal()
    const mine = {
      no_stop_seconds: 45, revenge_minutes: null, max_trades_per_day: 4, allowed_from_minute: 540, allowed_to_minute: 1_260, drawdown_max_bp: 250,
      budget_bp: 150, lock_trigger_bp: null, lock_level_bp: null, rollover_minute: 0, max_adds: 3, auto_record: 0,
      ctx_with_bp: 10_000, ctx_range_bp: 6_000, ctx_against_bp: 2_500, news_weight_bp: 0,
      prop_open_risk_max_bp: 200, prop_floating_loss_max_bp: null, prop_basis: 'equity_now',
    }
    const saved = await put(account.id, mine)
    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual(mine)
    expect(await (await app.request(`/api/live/accounts/${account.id}/guard-settings`)).json()).toEqual(mine)
    expect(listAllGuardSettings(temp.db)).toEqual([{ account_id: account.id, ...mine, updated_at: '2026-10-12T12:30:00+03:30' }])
  })

  it.each([
    ['a threshold left out', { no_stop_seconds: 45 }],
    ['a threshold out of range', { ...DEFAULT_GUARD_SETTINGS, no_stop_seconds: 0 }],
    ['a fraction of a second', { ...DEFAULT_GUARD_SETTINGS, no_stop_seconds: 45.5 }],
    ['hours with a start and no end', { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 540 }],
    ['hours that are no window', { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 540, allowed_to_minute: 540 }],
    ['a key that is not a threshold', { ...DEFAULT_GUARD_SETTINGS, daily_loss_max_bp: 200 }],
    ['a profit lock with a trigger and no level', { ...DEFAULT_GUARD_SETTINGS, lock_level_bp: null }],
    ['a lock level above its trigger', { ...DEFAULT_GUARD_SETTINGS, lock_trigger_bp: 100, lock_level_bp: 150 }],
    ['an end of day that is no minute of a day', { ...DEFAULT_GUARD_SETTINGS, rollover_minute: 1_440 }],
    ['a weight above 1.00', { ...DEFAULT_GUARD_SETTINGS, ctx_against_bp: 10_001 }],
    ['a weight switched off with a null — a weight is always a number', { ...DEFAULT_GUARD_SETTINGS, news_weight_bp: null }],
    ['a prop limit of nothing', { ...DEFAULT_GUARD_SETTINGS, prop_open_risk_max_bp: 0 }],
    ['a prop basis it does not know', { ...DEFAULT_GUARD_SETTINGS, prop_basis: 'equity' }],
  ])('refuses %s, and keeps what was there', async (_name, body) => {
    const { account, put } = journal()
    expect((await put(account.id, body)).status).toBe(400)
    expect(listAllGuardSettings(temp.db)).toEqual([])
  })

  it('answers 404 for an account that is not there', async () => {
    const { app, put } = journal()
    expect((await put(testId('ghost'), DEFAULT_GUARD_SETTINGS)).status).toBe(404)
    expect((await app.request(`/api/live/accounts/${testId('ghost')}/guard-settings`)).status).toBe(404)
  })
})

describe('«نادیده» on a high-impact release (5L-D)', () => {
  const ignore = (app: ReturnType<typeof journal>['app'], accountId: string, valueId: string, method: 'PUT' | 'DELETE') =>
    app.request(`/api/live/accounts/${accountId}/news/${valueId}/ignore`, {
      method, headers: { 'Content-Type': 'application/json' }, ...(method === 'PUT' ? { body: JSON.stringify({ broker_day: '2026-10-12' }) } : {}),
    })

  it('marks a release, answers it with the day’s alerts, and takes the mark back', async () => {
    const { app, account } = journal()
    expect(await (await ignore(app, account.id, '1001', 'PUT')).json()).toEqual({ ignored_news: ['1001'] })
    expect(await (await ignore(app, account.id, '1001', 'PUT')).json()).toEqual({ ignored_news: ['1001'] })
    const day = (await (await app.request(`/api/live/accounts/${account.id}/alerts?day=2026-10-12`)).json()) as { ignored_news: string[] }
    expect(day.ignored_news).toEqual(['1001'])
    expect(await (await ignore(app, account.id, '1001', 'DELETE')).json()).toEqual({ ignored_news: [] })
  })

  it('refuses a release id that is not one, and an account the journal does not hold', async () => {
    const { app, account } = journal()
    expect((await ignore(app, account.id, 'NFP', 'PUT')).status).toBe(404)
    expect((await ignore(app, testId('ghost'), '1001', 'PUT')).status).toBe(404)
  })
})

describe('«ساکت کردن امروز» on an alert’s line (FIELD-1C, D-585)', () => {
  const mute = (app: ReturnType<typeof journal>['app'], alertId: string, method: 'PUT' | 'DELETE') =>
    app.request(`/api/live/alerts/${alertId}/mute-today`, { method })
  const read = async (app: ReturnType<typeof journal>['app'], accountId: string) =>
    ((await (await app.request(`/api/live/accounts/${accountId}/alerts?day=2026-10-12`)).json()) as { muted_today: unknown[] }).muted_today

  it('mutes the stored alert’s rule and subject for its broker day, answers it with the day’s alerts, and undoes it', async () => {
    const { app, account, fire } = journal()
    const alert = fire({ rule: 'R13a', subject: '' })
    expect(await (await mute(app, alert.id, 'PUT')).json()).toEqual({ muted_today: [{ broker_day: '2026-10-12', rule: 'R13a', subject: '' }] })
    expect(await (await mute(app, alert.id, 'PUT')).json()).toEqual({ muted_today: [{ broker_day: '2026-10-12', rule: 'R13a', subject: '' }] })
    expect(await read(app, account.id)).toEqual([{ broker_day: '2026-10-12', rule: 'R13a', subject: '' }])
    expect(await (await mute(app, alert.id, 'DELETE')).json()).toEqual({ muted_today: [] })
    expect(await read(app, account.id)).toEqual([])
  })

  it('answers each mute with its broker day, so a tab holding two broker days says which lines are muted', async () => {
    const { app, account, fire } = journal()
    const before = fire({ rule: 'R13a', subject: '', broker_day: '2026-10-11', broker_time: '2026-10-11T23:50:00' })
    fire({ rule: 'R13a', subject: '', step: 1 })
    await mute(app, before.id, 'PUT')
    expect(await read(app, account.id)).toEqual([{ broker_day: '2026-10-11', rule: 'R13a', subject: '' }])
  })

  it('refuses an alert the journal does not hold', async () => {
    const { app } = journal()
    expect((await mute(app, testId('ghost'), 'PUT')).status).toBe(404)
    expect((await mute(app, testId('ghost'), 'DELETE')).status).toBe(404)
  })
})
