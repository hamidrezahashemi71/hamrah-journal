import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { createApp } from '../http/app.ts'
import { createAccount } from '../repository/accounts.ts'
import { applyDaySyncWrites } from '../repository/card-batch.ts'
import { getCard } from '../repository/cards.ts'
import { addSimPlayer } from '../repository/sim-players.ts'
import { INSTANT, makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createPlanChartStore, PLAN_CHART_FILE } from './settings-store.ts'

/**
 * **«پلن تازه روی چارت نشان داده شود»** (UX-11 item 28, D-1051): a plan is on the chart from its first save while the
 * journal's switch is on (on as shipped), whoever made it — his save and the day sync's alike; never another kind, never a
 * mechanical card; an edit never touches the mark; the switch is this machine's file, read whole and written whole.
 */
const AT = '2026-11-20T10:42:00+03:30'

let temp: TempDb
let app: ReturnType<typeof createApp>
let made = 0

beforeEach(() => {
  temp = makeTempDb()
  made = 0
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date(AT),
    newId: () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`,
  })
})
afterEach(() => {
  temp.cleanup()
})

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const send = (where: string, method: string, body: unknown) => app.request(where, json(method, body))

async function account(): Promise<string> {
  const response = await send('/api/accounts', 'POST', { name: 'Demo', account_type: 'PROP', broker: 'FTMO', opened_on: '2026-09-01', initial_balance_minor: 1_000_000 })
  expect(response.status).toBe(201)
  return ((await response.json()) as { id: string }).id
}
async function create(body: Record<string, unknown>): Promise<Card> {
  const response = await send('/api/cards', 'POST', { day: '2026-11-20', occurred_at: AT, body: 'OR-L, from below.', ...body })
  expect(response.status, await response.clone().text()).toBe(201)
  return (await response.json()) as Card
}
const newPlan = (accountId: string): Promise<Card> => create({ account_id: accountId, kind: 'PLAN', direction: 'LONG' })
const card = (accountId: string, kind: 'NOTE' | 'ANALYSIS'): Promise<Card> => create({ account_id: accountId, kind })
const switchTo = async (on: boolean): Promise<unknown> => (await send('/api/plan-chart/settings', 'PUT', { new_plan_on_chart: on })).json()
const stored = (id: string): unknown => temp.db.prepare('SELECT show_on_chart FROM cards WHERE id = ?').get(id)

describe('a new plan on the chart (D-1051)', () => {
  it('is on from its first save as shipped — the answer and the row say so', async () => {
    expect(await (await app.request('/api/plan-chart/settings')).json()).toEqual({ new_plan_on_chart: true })
    const plan = await newPlan(await account())
    expect(plan.show_on_chart).toBe(1)
    expect(stored(plan.id)).toEqual({ show_on_chart: 1 })
  })

  it('is off from its first save once he turns the switch off, and the switch is written to this machine\'s file', async () => {
    expect(await switchTo(false)).toEqual({ new_plan_on_chart: false })
    expect(JSON.parse(fs.readFileSync(path.join(temp.dataRoot, PLAN_CHART_FILE), 'utf8'))).toEqual({ new_plan_on_chart: false })
    const plan = await newPlan(await account())
    expect(stored(plan.id)).toEqual({ show_on_chart: 0 })
    expect(await switchTo(true)).toEqual({ new_plan_on_chart: true })
    expect(stored((await newPlan(await account())).id)).toEqual({ show_on_chart: 1 })
  })

  it('never marks another kind', async () => {
    const id = await account()
    for (const kind of ['NOTE', 'ANALYSIS'] as const) expect(stored((await card(id, kind)).id)).toEqual({ show_on_chart: 0 })
  })

  it('acts once: an edit leaves a plan he turned off off, and a switch turned off later leaves an existing plan on', async () => {
    const id = await account()
    const off = await newPlan(id)
    expect((await send(`/api/cards/${off.id}/show-on-chart`, 'PUT', { show_on_chart: false })).status).toBe(200)
    expect((await send(`/api/cards/${off.id}`, 'PATCH', { body: 'OR-L, from below, again.' })).status).toBe(200)
    expect(stored(off.id)).toEqual({ show_on_chart: 0 })
    const on = await newPlan(id)
    await switchTo(false)
    expect((await send(`/api/cards/${on.id}`, 'PATCH', { body: 'still on' })).status).toBe(200)
    expect(stored(on.id)).toEqual({ show_on_chart: 1 })
  })

  it('takes a client-sent mark nowhere: a create naming it is refused, whatever the switch', async () => {
    expect((await send('/api/cards', 'POST', { account_id: await account(), kind: 'PLAN', body: 'x', show_on_chart: 0 })).status).toBe(400)
  })

  it('is the day sync\'s too: a plan it writes is on while the switch is on, off while it is off', () => {
    const his = createAccount(temp.db, makeAccount({ name: 'His' })).id
    const pending = (ticket: string): Card => makeCardOfKind(his, CARD_KINDS.PLAN, { day: '2026-11-20', symbol: 'XAUUSD', direction: 'LONG', mt5_ticket: ticket, plan_source: 'PENDING_ORDER' })
    const [on] = applyDaySyncWrites(temp.db, [{ create: pending('ORDER:28001') }], INSTANT, true)
    const [off] = applyDaySyncWrites(temp.db, [{ create: pending('ORDER:28002') }], INSTANT, false)
    expect(on?.show_on_chart).toBe(1)
    expect(getCard(temp.db, off?.id ?? '')?.show_on_chart).toBe(0)
  })

  it('never marks a mechanical card — the player\'s record carries no wish of his (SIM-4)', () => {
    const his = createAccount(temp.db, makeAccount({ name: 'His', account_type: 'SIM' })).id
    const twin = createAccount(temp.db, makeAccount({ name: 'Mechanical · Sim', account_type: 'SIM', mt5_account_number: 10_500_001 })).id
    addSimPlayer(temp.db, 'SIM', { account_id: twin, of_account_id: his, is_on: true, switched_at: INSTANT, created_at: INSTANT })
    const plan = makeCardOfKind(twin, CARD_KINDS.PLAN, { day: '2026-11-20', symbol: 'XAUUSD', direction: 'LONG', mt5_ticket: 'ORDER:28003', plan_source: 'PENDING_ORDER' })
    const [written] = applyDaySyncWrites(temp.db, [{ create: plan }], INSTANT, true)
    expect(getCard(temp.db, written?.id ?? '')?.show_on_chart).toBe(0)
  })
})

describe('the switch\'s file (D-1051)', () => {
  it('reads as on when missing, unreadable or out of shape, and is never rewritten by a read', () => {
    const file = path.join(temp.dataRoot, PLAN_CHART_FILE)
    expect(createPlanChartStore(temp.dataRoot).read()).toEqual({ new_plan_on_chart: true })
    for (const text of ['{', '{"new_plan_on_chart":"no"}', '{"new_plan_on_chart":false,"extra":1}']) {
      fs.writeFileSync(file, text)
      expect(createPlanChartStore(temp.dataRoot).read()).toEqual({ new_plan_on_chart: true })
      expect(fs.readFileSync(file, 'utf8')).toBe(text)
    }
  })

  it('writes whole and reads back what it wrote, in a store opened after it', () => {
    createPlanChartStore(temp.dataRoot).write({ new_plan_on_chart: false })
    expect(createPlanChartStore(temp.dataRoot).read()).toEqual({ new_plan_on_chart: false })
    expect(fs.readdirSync(temp.dataRoot).filter((name) => name.includes('.tmp'))).toEqual([])
  })

  it('refuses a body of another shape, and writes nothing', async () => {
    expect((await send('/api/plan-chart/settings', 'PUT', { new_plan_on_chart: 1 })).status).toBe(400)
    expect(fs.existsSync(path.join(temp.dataRoot, PLAN_CHART_FILE))).toBe(false)
  })
})
