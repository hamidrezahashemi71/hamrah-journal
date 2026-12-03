import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { ChartLevelRow } from '../../shared/schemas/chart-level.ts'
import { localDay } from '../../shared/time.ts'
import { startPause } from '../http/day-pause.ts'
import { PLAN_CHART_PATH } from '../http/plan-chart-routes.ts'
import { createIndicatorStore, type IndicatorStore } from '../plan-chart/indicator-store.ts'
import { createAccount, getAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { listAllChartLevels, putBackChartLevel } from '../repository/chart-levels.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createPlanLinesFiles, type PlanLinesFiles, type StatusReader } from './files.ts'
import { levelRoutes } from './level-routes.ts'
import { createPlanLinesPass, mountPlanLines } from './pass.ts'

/**
 * **His levels and «اندیکاتور», through the routes** (CHART-1, the plan's §8 and §6; D-1129) — a real journal, real files in a
 * temp prep folder, the routes on a Hono app as the module's door mounts them. Scope-warden's never-cut: **the file is on
 * the disk before the POST answers** — no tick runs here. A file write that fails still answers 200 with the stored rows
 * and `file: 'pending'`, and the same add sent again adds nothing (data-integrity-reviewer's MAJOR 4 on the plan). One miss
 * refuses the whole write; `day` must be the header's; a clock stepped back never reaches the table's CHECK (a 500); a
 * paused day refuses nothing — levels are a display. Red-proofs, against this file alone: the file left to the tick
 * (`writeAccount` not called) — "before it answers" red; the clamp dropped in the rule — "a clock stepped back" red (a
 * 500 from the CHECK); a miss passed over instead of refusing — "one miss refuses" red; the settings written only at the
 * next tick — "PUT keeps" red; data-integrity-reviewer's three on this commit put back — the no-op judged after "on the
 * file" (a retried un-keep refused), `writeAccount`'s look at the folder outside its guard, PUT's tick unguarded — each red.
 */
const LOGIN = 96_440
const DAY = '2026-11-11'
/** 10:00 on the broker's clock (UTC+2). */
const NOW = new Date('2026-11-11T08:00:00Z')
const EOL = '\r\n'

let temp: TempDb
let folder: string
let root: string
let account: string
let store: IndicatorStore
let clock: Date

const bound = (login: number | null, clocked = true): string => {
  const id = createAccount(temp.db, makeAccount({ name: `account ${String(login)}`, mt5_account_number: login })).id
  if (clocked && login !== null) recordOffset(temp.db, { account_id: id, login, broker_day: DAY, offset_minutes: 120, measured_at: INSTANT })
  return id
}
const appOver = (files: (PlanLinesFiles & StatusReader) | null = createPlanLinesFiles(folder)) => {
  const pass = createPlanLinesPass({ db: temp.db, files, sim: false, overrides: () => store.read(), report: () => undefined })
  return new Hono().route(PLAN_CHART_PATH, levelRoutes({ db: temp.db, now: () => clock, pass, store, files }))
}
const post = (app: Hono, body: unknown, on = account) =>
  app.request(`${PLAN_CHART_PATH}/accounts/${on}/levels`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const add = (label: string, price_scaled: number, upper_scaled: number | null = null) => ({ id: randomUUID(), price_scaled, upper_scaled, price_scale: 100, label })
const onDisk = (name: string): string | null => (fs.existsSync(path.join(folder, name)) ? fs.readFileSync(path.join(folder, name), 'utf8') : null)
const level = (extra: Partial<ChartLevelRow>): ChartLevelRow => {
  const row: ChartLevelRow = {
    id: randomUUID(), account_id: account, symbol: 'XAUUSD', day: DAY, price_scaled: 364_050, upper_scaled: null, price_scale: 100, label: 'سقف',
    kind: null, kept: 0, source_card_id: null, position: 0, created_at: '2026-11-11T07:00:00.000Z', updated_at: '2026-11-11T07:00:00.000Z', removed_at: null, ...extra,
  }
  putBackChartLevel(temp.db, row)
  return row
}

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-level-routes-'))
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-level-root-'))
  store = createIndicatorStore(root)
  account = bound(LOGIN)
  clock = NOW
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
  fs.rmSync(root, { recursive: true, force: true })
})

describe('POST …/levels — his levels written', () => {
  it('stores them and writes the file BEFORE it answers — no tick: a zone, a line, his Farsi as typed', async () => {
    const zone = add('ناحیهٔ فروش؛ چهار تست', 362_500, 362_890)
    const line = add('سقف پایین‌تر صبح', 364_050)
    const answer = await post(appOver(), { symbol: 'XAUUSD', day: DAY, add: [zone, line] })
    expect(answer.status).toBe(200)
    const body = (await answer.json()) as { file: string; rows: ChartLevelRow[]; day: string; symbol: string }
    expect(body).toMatchObject({ file: 'written', day: DAY, symbol: 'XAUUSD' })
    expect(body.rows.map((row) => [row.id, row.kind, row.position, row.created_at])).toEqual([[zone.id, 'ZONE', 0, NOW.toISOString()], [line.id, null, 1, NOW.toISOString()]])
    expect(onDisk(`levels_${String(LOGIN)}_XAUUSD.csv`)).toBe([
      `#hamrah-levels v1,${String(LOGIN)},XAUUSD,${DAY}`, 'level_id,kind,price,upper,label',
      `${zone.id},Z,3625.00,3628.90,ناحیهٔ فروش؛ چهار تست`, `${line.id},-,3640.50,,سقف پایین‌تر صبح`, '#end,2', '',
    ].join(EOL))
  })

  it('a file write that fails answers 200 with the stored rows and «pending» — and the same add again adds nothing', async () => {
    const real = createPlanLinesFiles(folder)
    const refusing: PlanLinesFiles & StatusReader = { ...real, write: () => { throw Object.assign(new Error('EPERM: rename'), { code: 'EPERM' }) } }
    const app = appOver(refusing)
    const one = add('کف روز', 360_750)
    const first = await post(app, { symbol: 'XAUUSD', day: DAY, add: [one] })
    expect(first.status).toBe(200)
    expect(await first.json()).toMatchObject({ file: 'pending', rows: [{ id: one.id }] })
    const again = await post(app, { symbol: 'XAUUSD', day: DAY, add: [one] })
    expect(await again.json()).toMatchObject({ file: 'pending', rows: [{ id: one.id }] })
    expect(listAllChartLevels(temp.db)).toHaveLength(1)
  })

  it('a prep folder that cannot even be looked at answers «pending» after the commit — never a 500', async () => {
    const real = createPlanLinesFiles(folder)
    const locked: PlanLinesFiles & StatusReader = { ...real, ready: () => { throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' }) } }
    const one = add('قفل', 361_500)
    const answer = await post(appOver(locked), { symbol: 'XAUUSD', day: DAY, add: [one] })
    expect(answer.status).toBe(200)
    expect(await answer.json()).toMatchObject({ file: 'pending', rows: [{ id: one.id }] })
  })

  it('says «none» where this journal writes no file — an account bound to no login, or no prep folder', async () => {
    const unbound = bound(null)
    clock = new Date()
    const today = localDay(clock) // his own day: an unbound account's header day is local
    expect(await (await post(appOver(), { symbol: 'XAUUSD', day: today, add: [add('x', 364_050)] }, unbound)).json()).toMatchObject({ file: 'none' })
    clock = NOW
    expect(await (await post(appOver(null), { symbol: 'XAUUSD', day: DAY, add: [add('y', 364_050)] })).json()).toMatchObject({ file: 'none' })
  })

  it('refuses the whole write on one miss — an id of another account or another symbol — and writes nothing', async () => {
    const other = bound(53_238_766)
    const theirs = level({ account_id: other })
    const gold = level({ label: 'خود' })
    const us30 = level({ symbol: 'US30', price_scale: 10, price_scaled: 445_125, label: 'RN' })
    const app = appOver()
    for (const remove of [[gold.id, theirs.id], [gold.id, us30.id]]) {
      const answer = await post(app, { symbol: 'XAUUSD', day: DAY, add: [add('تازه', 361_000)], remove })
      expect(answer.status).toBe(409)
      expect(await answer.json()).toMatchObject({ refused: 'MISS' })
    }
    expect(listAllChartLevels(temp.db).map((row) => [row.id, row.removed_at])).toEqual([[theirs.id, null], [gold.id, null], [us30.id, null]].sort())
    expect(onDisk(`levels_${String(LOGIN)}_XAUUSD.csv`)).toBeNull()
  })

  it('refuses a day that is not the header’s, an account whose clock was never measured, a symbol it does not define', async () => {
    const app = appOver()
    expect(await (await post(app, { symbol: 'XAUUSD', day: '2026-11-10', add: [add('a', 364_050)] })).json()).toEqual({ refused: 'NOT_TODAY' })
    expect(await (await post(app, { symbol: 'XAUUSD', day: DAY, add: [add('b', 364_050)] }, bound(77_777, false))).json()).toEqual({ refused: 'NO_CLOCK' })
    expect(await (await post(app, { symbol: 'EURUSD', day: DAY, add: [add('c', 116_050)] })).json()).toEqual({ refused: 'NOT_AN_INSTRUMENT', symbol: 'EURUSD' })
    expect((await post(app, { symbol: 'XAUUSD', day: DAY, add: [add('d', 364_050)] }, randomUUID())).status).toBe(404)
    expect((await post(app, { symbol: 'XAUUSD', day: DAY, add: [{ ...add('e', 364_050), label: 'two\nlines' }] })).status).toBe(400)
    expect(listAllChartLevels(temp.db)).toEqual([])
  })

  it('revives and removes as the rule says: an earlier day’s unkept row never comes back; un-keeping an earlier day’s row removes it', async () => {
    const app = appOver()
    const old = level({ day: '2026-11-10', created_at: '2026-11-10T07:00:00.000Z', updated_at: '2026-11-10T20:00:00.000Z', removed_at: '2026-11-10T20:00:00.000Z' })
    expect(await (await post(app, { symbol: 'XAUUSD', day: DAY, revive: [old.id] })).json()).toEqual({ refused: 'MISS', id: old.id })
    const kept = level({ day: '2026-11-09', kept: 1, position: 1, label: 'ماندگار' })
    const answer = (await (await post(app, { symbol: 'XAUUSD', day: DAY, change: [{ id: kept.id, kept: false }] })).json()) as { rows: ChartLevelRow[] }
    expect(answer.rows).toEqual([])
    expect(listAllChartLevels(temp.db).find((row) => row.id === kept.id)).toMatchObject({ kept: 0, removed_at: NOW.toISOString() })
    // Its answer lost, the same un-keep again: nothing, never a refusal (data-integrity-reviewer's MAJOR 1 on commit 5).
    const again = await post(app, { symbol: 'XAUUSD', day: DAY, change: [{ id: kept.id, kept: false }] })
    expect(again.status).toBe(200)
    expect(listAllChartLevels(temp.db).find((row) => row.id === kept.id)).toMatchObject({ kept: 0, removed_at: NOW.toISOString() })
  })

  it('a repeated remove, revive and add are each nothing — the instants never move', async () => {
    const app = appOver()
    const one = level({})
    await post(app, { symbol: 'XAUUSD', day: DAY, remove: [one.id] })
    const removed = listAllChartLevels(temp.db)[0]
    clock = new Date(NOW.getTime() + 60_000)
    expect((await post(app, { symbol: 'XAUUSD', day: DAY, remove: [one.id] })).status).toBe(200)
    expect(listAllChartLevels(temp.db)[0]).toEqual(removed)
    await post(app, { symbol: 'XAUUSD', day: DAY, revive: [one.id] })
    const revived = listAllChartLevels(temp.db)[0]
    clock = new Date(NOW.getTime() + 120_000)
    await post(app, { symbol: 'XAUUSD', day: DAY, revive: [one.id] })
    expect(listAllChartLevels(temp.db)[0]).toEqual(revived)
    const twice = add('دوبار', 362_000)
    await post(app, { symbol: 'XAUUSD', day: DAY, add: [twice] })
    await post(app, { symbol: 'XAUUSD', day: DAY, add: [twice] })
    expect(listAllChartLevels(temp.db)).toHaveLength(2)
    expect(await (await post(app, { symbol: 'XAUUSD', day: DAY, remove: [one.id], revive: [one.id] })).json()).toEqual({ refused: 'DUPLICATE_ID', id: one.id })
  })

  it('a clock stepped back: the removal is stamped at the level’s own creation — 200, never the table’s 500', async () => {
    const app = appOver()
    const later = level({ created_at: '2026-11-11T09:00:00.000Z', updated_at: '2026-11-11T09:00:00.000Z' })
    const answer = await post(app, { symbol: 'XAUUSD', day: DAY, remove: [later.id] })
    expect(answer.status).toBe(200)
    expect(listAllChartLevels(temp.db)[0]).toMatchObject({ updated_at: '2026-11-11T09:00:00.000Z', removed_at: '2026-11-11T09:00:00.000Z' })
  })

  it('refuses the 41st level the file would carry, and writes none of the write', async () => {
    const app = appOver()
    for (let at = 0; at < 40; at += 1) level({ position: at, price_scaled: 360_000 + at, label: `L${String(at)}` })
    const answer = await post(app, { symbol: 'XAUUSD', day: DAY, add: [add('41', 365_000)] })
    expect(answer.status).toBe(409)
    expect(await answer.json()).toEqual({ refused: 'TOO_MANY', max: 40 })
    expect(listAllChartLevels(temp.db)).toHaveLength(40)
  })

  it('a paused day refuses nothing: levels are a display (PAUSE-1)', async () => {
    const owner = getAccount(temp.db, account)
    if (owner === null) throw new Error('no account')
    expect('pause' in startPause(temp.db, owner, { until: 'resumed' }, NOW, () => randomUUID())).toBe(true)
    expect((await post(appOver(), { symbol: 'XAUUSD', day: DAY, add: [add('در مکث', 364_050)] })).status).toBe(200)
  })
})

describe('GET …/levels', () => {
  it('answers the header’s day, the ceiling, and what each symbol’s file carries — today’s and the kept ones, never a removed one', async () => {
    const today = level({ label: 'امروز' })
    const kept = level({ day: '2026-11-09', kept: 1, position: 1, label: 'ماندگار' })
    level({ day: '2026-11-10', label: 'دیروز' })
    level({ removed_at: '2026-11-11T07:30:00.000Z', label: 'برداشته' })
    const answer = (await (await appOver().request(`${PLAN_CHART_PATH}/accounts/${account}/levels`)).json()) as { day: string; ceiling: number; symbols: { symbol: string; price_scale: number; rows: ChartLevelRow[] }[] }
    expect(answer.day).toBe(DAY)
    expect(answer.ceiling).toBe(40)
    expect(answer.symbols.map((one) => [one.symbol, one.price_scale, one.rows.map((row) => row.id)])).toEqual([['US30', 10, []], ['XAUUSD', 100, [today.id, kept.id]]])
  })
})

describe('«اندیکاتور» — GET …/indicator and PUT /indicator', () => {
  const fixture = fs.readFileSync(new URL('../../indicator/tests/fixtures/status_96440_XAUUSD_M5.txt', import.meta.url))

  it('answers his overrides and each chart of the login’s status, with its age — another login’s and a damaged one left out', async () => {
    fs.writeFileSync(path.join(folder, 'status_96440_XAUUSD_M5.txt'), fixture)
    fs.writeFileSync(path.join(folder, 'status_96440_XAUUSD_M1.txt'), fixture.subarray(0, 200))
    fs.writeFileSync(path.join(folder, 'status_53238766_XAUUSD_M5.txt'), fixture)
    const written = new Date('2026-11-11T07:59:58Z') // a whole second: no fraction of a millisecond to round
    fs.utimesSync(path.join(folder, 'status_96440_XAUUSD_M5.txt'), written, written)
    clock = new Date(written.getTime() + 2_000)
    store.write({ day_hl: '1' })
    const answer = (await (await appOver().request(`${PLAN_CHART_PATH}/accounts/${account}/indicator`)).json()) as { overrides: unknown; charts: { symbol: string; timeframe: string; version: string; age_ms: number; items: unknown[] }[] }
    expect(answer.overrides).toEqual({ day_hl: '1' })
    expect(answer.charts.map((chart) => [chart.symbol, chart.timeframe, chart.version, chart.age_ms, chart.items.length])).toEqual([['XAUUSD', 'M5', '1.03', 2_000, 19]])
  })

  it('answers no chart where 1.03 never ran — 1.02 writes no status', async () => {
    expect(await (await appOver().request(`${PLAN_CHART_PATH}/accounts/${account}/indicator`)).json()).toEqual({ overrides: {}, charts: [] })
  })

  it('PUT keeps his whole set and writes every bound login’s settings file at once — and refuses a key out of shape', async () => {
    const app = appOver()
    const put = (body: unknown) => app.request(`${PLAN_CHART_PATH}/indicator`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const answer = await put({ overrides: { level_text: 'price', day_hl: '1' } })
    expect(answer.status).toBe(200)
    expect(await answer.json()).toEqual({ overrides: { level_text: 'price', day_hl: '1' } })
    expect(onDisk(`settings_${String(LOGIN)}.csv`)).toBe([`#hamrah-indicator v1,${String(LOGIN)}`, 'key,value', 'day_hl,1', 'level_text,price', '#end,2', ''].join(EOL))
    expect((await put({ overrides: { 'Day HL': '1' } })).status).toBe(400)
    expect(store.read()).toEqual({ level_text: 'price', day_hl: '1' })
  })

  it('PUT keeps his set and answers 200 even when the files cannot be written now — the loop’s tick writes them', async () => {
    const real = createPlanLinesFiles(folder)
    const locked: PlanLinesFiles & StatusReader = { ...real, list: () => { throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' }) } }
    const answer = await appOver(locked).request(`${PLAN_CHART_PATH}/indicator`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ overrides: { day_hl: '1' } }) })
    expect(answer.status).toBe(200)
    expect(store.read()).toEqual({ day_hl: '1' })
  })
})

describe('the module’s one door', () => {
  it('mounts the four routes under /api/plan-chart, beside nothing of its own', () => {
    const app = new Hono()
    mountPlanLines({ app, db: temp.db, env: { HAMRAH_PREP_FOLDER: folder }, dataRoot: root, sim: false })
    expect(app.routes.map((route) => `${route.method} ${route.path}`).filter((route, at, all) => all.indexOf(route) === at)).toEqual([
      'GET /api/plan-chart/accounts/:id/levels', 'POST /api/plan-chart/accounts/:id/levels', 'GET /api/plan-chart/accounts/:id/indicator', 'PUT /api/plan-chart/indicator',
    ])
  })
})
