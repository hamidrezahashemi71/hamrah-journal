import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../shared/live-guard/status.ts'
import { CEILING_DEFAULTS } from '../../shared/schemas/ceiling-settings.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import { AI_DEFAULTS, DEFAULT_GUARD_SETTINGS, DEFAULT_GUARD_THRESHOLDS, DEFAULT_PROP_RULES, EXEC_DEFAULTS, IDENTITY_DEFAULTS, PLAN_BUILD_DEFAULTS } from '../../shared/schemas/guard-settings.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllAlerts, recordAlert } from '../repository/alert-events.ts'
import { openPush } from '../repository/alert-pushes.ts'
import { listAllGuardSettings } from '../repository/guard-settings.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { addPlanConditionEvent } from '../repository/plan-condition-events.ts'
import { makeAccount, makeCardOfKind, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import { mountLive } from './live-routes.ts'

/**
 * **The live guard's routes** (5L-A): the alerts of a day beside what the guard is doing, and its thresholds. Mounted
 * the way `main.ts` mounts them. They read the journal's own rows and a status handed in — never MetaTrader.
 */

/** His current thresholds, without the day's three rules — what the account editor's form sends (D-668). */
const THRESHOLDS = DEFAULT_GUARD_THRESHOLDS

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const NOW = new Date('2026-10-12T12:30:00+03:30')

/** `makeAccount` is a PROP account with no prop rule and no day end set: «سازگاری قوانین» names both (SURVIVE-1). */
const UNSET_PROP = [expect.objectContaining({ key: 'a' }), expect.objectContaining({ key: 'e' })]

function journal(status: GuardStatus = { state: 'off' }) {
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => NOW })
  mountLive(app, { db: temp.db, now: () => NOW, status: () => status, readNow: () => null })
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
      trades: { n: 1, max: 2 },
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
    expect(await answer.json()).toEqual({ alerts: [first, later], pushes: [unsent], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard: watching, rule_findings: UNSET_PROP, plan_conditions: [] })
  })

  it('answers the day’s plans’ rules that fired — the strip’s line (SIG-A engine, D-860) — and no other day’s', async () => {
    const { app, account } = journal()
    const plan = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: '2026-10-12', symbol: 'XAUUSD', direction: 'LONG' }), BY_OWNER)
    const fired = (day: string, hour: number) => {
      const minute = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), hour, 0) / 1000
      addPlanConditionEvent(temp.db, {
        id: testId('rule'), account_id: account.id, card_id: plan.id, symbol: 'XAUUSD', side: 'LONG', condition: hour === 12 ? 'EXIT_BY_TIME' : 'INVALIDATION',
        invalidation_kind: hour === 12 ? null : 'M5_CLOSE_BEYOND', fired_time: minute, bar_time: hour === 12 ? null : minute - 300, level_scaled: hour === 12 ? null : 439_000,
        price_scaled: hour === 12 ? null : 438_900, price_scale: 100, broker_offset_minutes: 180, broker_day: day, detected_at: '2026-10-12T12:16:38+03:30', cancel_when: null,
      })
    }
    fired('2026-10-12', 12)
    fired('2026-10-11', 15)
    const answer = (await (await app.request(`/api/live/accounts/${account.id}/alerts?day=2026-10-12`)).json()) as { plan_conditions: { condition: string; broker_day: string }[] }
    expect(answer.plan_conditions.map((event) => [event.condition, event.broker_day])).toEqual([['EXIT_BY_TIME', '2026-10-12']])
  })

  it('answers no alerts and the guard’s state for a quiet day', async () => {
    const { app, account } = journal({ state: 'absent', reason: 'terminal' })
    const answer = await app.request(`/api/live/accounts/${account.id}/alerts?day=2026-10-12`)
    expect(await answer.json()).toEqual({ alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard: { state: 'absent', reason: 'terminal' }, rule_findings: UNSET_PROP, plan_conditions: [] })
  })

  /**
   * SURVIVE-1 §4 (D-782): worked from Settings at the read, so the finding goes on the very next read after the save
   * that fixes it — no tick, no guard, no alert row. Red-proof: the findings left out of the read.
   */
  it('answers «سازگاری قوانین» from Settings as they are at the read', async () => {
    const { app } = journal()
    const prop = createAccount(temp.db, makeAccount({ account_type: 'PROP', daily_loss_max_bp: 200, risk_pct_max_bp: 73 }))
    const read = async () => ((await (await app.request(`/api/live/accounts/${prop.id}/alerts?day=2026-10-12`)).json()) as { rule_findings: { key: string }[] }).rule_findings
    expect((await read()).map((finding) => finding.key)).toEqual(['a', 'e'])

    const fenefx = { ...DEFAULT_PROP_RULES, prop_daily_dd_max_bp: 500, prop_total_dd_max_bp: 1_200, prop_target_bp: 1_000, prop_min_trading_days: 5 }
    const saved = await app.request(`/api/live/accounts/${prop.id}/prop-rules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fenefx) })
    expect(saved.status).toBe(200)
    expect((await read()).map((finding) => finding.key)).toEqual(['e'])
    expect(listAllAlerts(temp.db)).toEqual([])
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

  it('saves the whole set of thresholds, a null as off, stamped with the instant of the save', async () => {
    const { app, account, put } = journal()
    const mine = {
      no_stop_seconds: 45, revenge_minutes: null, allowed_from_minute: 540, allowed_to_minute: 1_260, drawdown_max_bp: 250,
      budget_bp: 150, lock_trigger_bp: null, lock_level_bp: null, rollover_minute: 0, max_adds: 3, auto_record: 0,
      ctx_with_bp: 10_000, ctx_range_bp: 6_000, ctx_against_bp: 2_500, news_weight_bp: 0,
    }
    // The day's rules are not the account editor's (D-668), nor the prop firm's (D-679): an account with no row keeps their defaults.
    const whole = {
      ...mine, max_trades_per_day: null, end_moods: ['IMPATIENT', 'GREEDY', 'ANGRY'], balance_intraday: null, ...DEFAULT_PROP_RULES,
      first_touch_warning: DEFAULT_GUARD_SETTINGS.first_touch_warning, missed_urge_minutes: DEFAULT_GUARD_SETTINGS.missed_urge_minutes,
      ...CEILING_DEFAULTS, // 0097: the four of a new plan's ceiling, «قوانین روز»'s too
      ...EXEC_DEFAULTS, // 0044, 0077: the executor's switch and the lapse minutes, not the editor's either
      ...AI_DEFAULTS, // 0048: «گفت‌وگو»'s three, nor these
      ...PLAN_BUILD_DEFAULTS, // 0051: «قواعد پلن»'s four, nor these
      ...IDENTITY_DEFAULTS, // 0062: «هویت و چالش»'s two, nor these
    }
    const saved = await put(account.id, mine)
    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual(whole)
    expect(await (await app.request(`/api/live/accounts/${account.id}/guard-settings`)).json()).toEqual(whole)
    // The backup's row also carries the retired `stale_plans` (D-1030), at the table's DEFAULT.
    // The backup's row: the retired `stale_plans` and the two voices (0084) ride in it at their defaults — no form writes them.
    expect(listAllGuardSettings(temp.db)).toEqual([{ account_id: account.id, ...whole, stale_plans: 'ASK', signal_notice: 0, fill_sound: 1, order_end_sound: 1, updated_at: '2026-10-12T12:30:00+03:30' }])
  })

  it.each([
    ['a threshold left out', { no_stop_seconds: 45 }],
    ['a threshold out of range', { ...THRESHOLDS, no_stop_seconds: 0 }],
    ['a fraction of a second', { ...THRESHOLDS, no_stop_seconds: 45.5 }],
    ['hours with a start and no end', { ...THRESHOLDS, allowed_from_minute: 540 }],
    ['hours that are no window', { ...THRESHOLDS, allowed_from_minute: 540, allowed_to_minute: 540 }],
    ['a key that is not a threshold', { ...THRESHOLDS, daily_loss_max_bp: 200 }],
    ['one of the day’s rules, which is «قوانین روز»’s to save', { ...THRESHOLDS, max_trades_per_day: 2 }],
    ['a profit lock with a trigger and no level', { ...THRESHOLDS, lock_level_bp: null }],
    ['a lock level above its trigger', { ...THRESHOLDS, lock_trigger_bp: 100, lock_level_bp: 150 }],
    ['an end of day that is no minute of a day', { ...THRESHOLDS, rollover_minute: 1_440 }],
    ['a weight above 1.00', { ...THRESHOLDS, ctx_against_bp: 10_001 }],
    ['a weight switched off with a null — a weight is always a number', { ...THRESHOLDS, news_weight_bp: null }],
    // PROP-2 (D-679): the prop firm's rules are «قوانین پراپ»'s to save — even a valid one is refused here.
    ['a prop limit, which is «قوانین پراپ»’s to save', { ...THRESHOLDS, prop_open_risk_max_bp: 200 }],
    ['a prop basis', { ...THRESHOLDS, prop_basis: 'equity_now' }],
  ])('refuses %s, and keeps what was there', async (_name, body) => {
    const { account, put } = journal()
    expect((await put(account.id, body)).status).toBe(400)
    expect(listAllGuardSettings(temp.db)).toEqual([])
  })

  it('answers 404 for an account that is not there', async () => {
    const { app, put } = journal()
    expect((await put(testId('ghost'), THRESHOLDS)).status).toBe(404)
    expect((await app.request(`/api/live/accounts/${testId('ghost')}/guard-settings`)).status).toBe(404)
  })
})

describe('«قوانین روز» — the day’s rules (GREEN-2, D-668)', () => {
  const putRules = (app: ReturnType<typeof journal>['app'], id: string, body: unknown) =>
    app.request(`/api/live/accounts/${id}/day-rules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const RULES = { max_trades_per_day: 2, end_moods: ['GREEDY'], balance_intraday: 0, first_touch_warning: 'تاچ اول — صبر کن', missed_urge_minutes: 30, plan_min_bp: 15, day_stop_losses: null, day_stop_group_seconds: 0, week_kill_r_hundredths: 350 }

  it('saves the three and leaves every threshold as it was', async () => {
    const { app, account, put } = journal()
    const thresholds = { ...THRESHOLDS, no_stop_seconds: 45 }
    expect((await put(account.id, thresholds)).status).toBe(200)
    const saved = await putRules(app, account.id, RULES)
    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual({ ...thresholds, ...RULES, ...DEFAULT_PROP_RULES, ...EXEC_DEFAULTS, ...AI_DEFAULTS, ...PLAN_BUILD_DEFAULTS, ...IDENTITY_DEFAULTS })
    // And the thresholds' save, after it, leaves the three as they are.
    expect(await (await put(account.id, { ...thresholds, revenge_minutes: 20 })).json()).toEqual({ ...thresholds, revenge_minutes: 20, ...RULES, ...DEFAULT_PROP_RULES, ...EXEC_DEFAULTS, ...AI_DEFAULTS, ...PLAN_BUILD_DEFAULTS, ...IDENTITY_DEFAULTS })
  })

  it('starts an account with no row on the thresholds’ defaults', async () => {
    const { app, account } = journal()
    expect(await (await putRules(app, account.id, RULES)).json()).toEqual({ ...DEFAULT_GUARD_SETTINGS, ...RULES })
  })

  it.each([
    ['a rule left out', { max_trades_per_day: 2, end_moods: [] }],
    ['a mood it does not know', { ...RULES, end_moods: ['FOMO'] }],
    ['a mood twice', { ...RULES, end_moods: ['GREEDY', 'GREEDY'] }],
    ['moods out of the picker’s order', { ...RULES, end_moods: ['ANGRY', 'GREEDY'] }],
    ['a balance switch that is no switch', { ...RULES, balance_intraday: 2 }],
    ['no trades at all', { ...RULES, max_trades_per_day: 0 }],
    // SIZE-CEIL-1 (0097): each figure outside its range, a fraction, and the one that has no "off" but 0.
    ['one of the ceiling’s figures left out', Object.fromEntries(Object.entries(RULES).filter(([key]) => key !== 'plan_min_bp'))],
    ['a least risk of nothing', { ...RULES, plan_min_bp: 0 }],
    ['a least risk above the whole balance', { ...RULES, plan_min_bp: 10_001 }],
    ['no losses at all', { ...RULES, day_stop_losses: 0 }],
    ['a hundred losses', { ...RULES, day_stop_losses: 100 }],
    ['a grouping switched off with a null — 0 is its off', { ...RULES, day_stop_group_seconds: null }],
    ['a grouping longer than an hour', { ...RULES, day_stop_group_seconds: 3_601 }],
    ['a weekly figure of nothing', { ...RULES, week_kill_r_hundredths: 0 }],
    ['a weekly figure as a loss — it is stored as a size', { ...RULES, week_kill_r_hundredths: -400 }],
    ['a fraction of a hundredth of R', { ...RULES, week_kill_r_hundredths: 400.5 }],
    ['a threshold, which is the account editor’s', { ...RULES, no_stop_seconds: 45 }],
  ])('refuses %s, and keeps what was there', async (_name, body) => {
    const { app, account } = journal()
    expect((await putRules(app, account.id, body)).status).toBe(400)
    expect(listAllGuardSettings(temp.db)).toEqual([])
  })

  it('answers 404 for an account that is not there', async () => {
    const { app } = journal()
    expect((await putRules(app, testId('ghost'), RULES)).status).toBe(404)
  })
})

describe('«گفت‌وگو»’s three — model, daily budget, time gates (AI-1A, D-796)', () => {
  const putAi = (app: ReturnType<typeof journal>['app'], id: string, body: unknown) =>
    app.request(`/api/live/accounts/${id}/ai-rules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const AI = { ai_model: 'claude-opus-5-5', ai_daily_budget_tokens: 20_000, ai_time_gates: 0 }

  it('saves the three and leaves every other setting as it was', async () => {
    const { app, account, put } = journal()
    const thresholds = { ...THRESHOLDS, no_stop_seconds: 45 }
    expect((await put(account.id, thresholds)).status).toBe(200)
    expect(await (await putAi(app, account.id, AI)).json()).toEqual({ ...DEFAULT_GUARD_SETTINGS, ...thresholds, ...AI })
  })

  it.each([
    ['a budget under 1000', { ...AI, ai_daily_budget_tokens: 999 }],
    ['a model that is not Claude', { ...AI, ai_model: 'gpt-5' }],
    ['a key in the body', { ...AI, key: 'sk-ant-api03-x' }],
  ])('refuses %s', async (_name, body) => {
    const { app, account } = journal()
    expect((await putAi(app, account.id, body)).status).toBe(400)
    expect(listAllGuardSettings(temp.db)).toEqual([])
  })
})

describe('«قواعد پلن» — the stop buffers and K (PLAN-3, D-836)', () => {
  const putPlan = (app: ReturnType<typeof journal>['app'], id: string, body: unknown) =>
    app.request(`/api/live/accounts/${id}/plan-build-rules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const MINE = { stop_atr_sp2l_hundredths: 80, stop_atr_blsh_hundredths: 120, stop_atr_trend_hundredths: 150, entry_far_atr_hundredths: 75 }

  it('saves the four and leaves every other setting as it was', async () => {
    const { app, account, put } = journal()
    const thresholds = { ...THRESHOLDS, no_stop_seconds: 45 }
    expect((await put(account.id, thresholds)).status).toBe(200)
    expect(await (await putPlan(app, account.id, MINE)).json()).toEqual({ ...DEFAULT_GUARD_SETTINGS, ...thresholds, ...MINE })
  })

  it.each([
    ['a buffer under 0.10 ATR', { ...MINE, stop_atr_sp2l_hundredths: 9 }],
    ['K over 5.00 ATR', { ...MINE, entry_far_atr_hundredths: 501 }],
    ['a factor left out', { stop_atr_sp2l_hundredths: 100 }],
  ])('refuses %s', async (_name, body) => {
    const { app, account } = journal()
    expect((await putPlan(app, account.id, body)).status).toBe(400)
    expect(listAllGuardSettings(temp.db)).toEqual([])
  })
})

describe('«قوانین پراپ» — the prop firm’s rules (PROP-1, PROP-2; D-679)', () => {
  const putProp = (app: ReturnType<typeof journal>['app'], id: string, body: unknown) =>
    app.request(`/api/live/accounts/${id}/prop-rules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const FENEFX = { ...DEFAULT_PROP_RULES, prop_daily_dd_max_bp: 500, prop_total_dd_max_bp: 1_200, prop_phase: '1', prop_target_bp: 1_000, prop_min_trading_days: 5 }

  it('saves the ten and leaves every threshold and day rule as it was — and neither of theirs touches the ten', async () => {
    const { app, account, put } = journal()
    const thresholds = { ...THRESHOLDS, no_stop_seconds: 45 }
    expect((await put(account.id, thresholds)).status).toBe(200)
    const saved = await putProp(app, account.id, FENEFX)
    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual({ ...DEFAULT_GUARD_SETTINGS, ...thresholds, ...FENEFX })
    expect(await (await put(account.id, { ...thresholds, revenge_minutes: 20 })).json()).toMatchObject(FENEFX)
  })

  it.each([
    ['a rule left out', { ...FENEFX, prop_phase: undefined }],
    ['a ceiling of nothing', { ...FENEFX, prop_daily_dd_max_bp: 0 }],
    ['a phase it does not know', { ...FENEFX, prop_phase: '3' }],
    ['a basis it does not know', { ...FENEFX, prop_daily_dd_basis: 'equity_now' }],
    ['a threshold, which is the account editor’s', { ...FENEFX, no_stop_seconds: 45 }],
  ])('refuses %s, and keeps what was there', async (_name, body) => {
    const { app, account } = journal()
    expect((await putProp(app, account.id, body)).status).toBe(400)
    expect(listAllGuardSettings(temp.db)).toEqual([])
  })

  it('answers 404 for an account that is not there', async () => {
    const { app } = journal()
    expect((await putProp(app, testId('ghost'), FENEFX)).status).toBe(404)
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
