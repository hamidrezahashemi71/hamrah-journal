import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **«نمایش روی چارت», through the real route** (PLAN-LINES-1, migration 0065, D-961): his mark on a #plan, ★'s shape — not
 * a card edit (no `updated_at`, no revision), never in a card save, on a live #plan only.
 */
const AT = '2026-11-11T10:42:00+03:30'
let clock = new Date(AT)

let temp: TempDb
let app: ReturnType<typeof createApp>
let made = 0

beforeEach(() => {
  temp = makeTempDb()
  made = 0
  clock = new Date(AT)
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => clock,
    newId: () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`,
  })
})
afterEach(() => {
  temp.cleanup()
})

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const send = (path: string, method: string, body: unknown) => app.request(path, json(method, body))
const mark = (id: string, on: boolean) => send(`/api/cards/${id}/show-on-chart`, 'PUT', { show_on_chart: on })

async function account(): Promise<string> {
  const response = await send('/api/accounts', 'POST', { name: 'Alpari demo', account_type: 'PROP', broker: 'FTMO', opened_on: '2026-09-01', initial_balance_minor: 1_000_000 })
  expect(response.status).toBe(201)
  return ((await response.json()) as { id: string }).id
}
async function card(accountId: string, kind: 'PLAN' | 'NOTE', more: Record<string, unknown> = {}): Promise<Card> {
  const response = await send('/api/cards', 'POST', { account_id: accountId, kind, day: '2026-11-11', occurred_at: AT, body: 'OR-L, from below.', ...more })
  expect(response.status, await response.clone().text()).toBe(201)
  return (await response.json()) as Card
}
const row = (id: string): unknown => temp.db.prepare('SELECT show_on_chart, updated_at FROM cards WHERE id = ?').get(id)
const revisions = (id: string): unknown => temp.db.prepare('SELECT COUNT(*) AS n FROM card_revisions WHERE card_id = ?').get(id)

describe('«نمایش روی چارت»', () => {
  it('marks and unmarks a #plan with no card edit: updated_at stays, no revision is written', async () => {
    const plan = await card(await account(), 'PLAN', { direction: 'LONG' })
    const before = revisions(plan.id)
    clock = new Date('2026-11-11T11:00:00+03:30')
    expect(await (await mark(plan.id, true)).json()).toEqual({ show_on_chart: 1 })
    expect(row(plan.id)).toEqual({ show_on_chart: 1, updated_at: plan.updated_at })
    expect(await (await mark(plan.id, false)).json()).toEqual({ show_on_chart: 0 })
    expect(row(plan.id)).toEqual({ show_on_chart: 0, updated_at: plan.updated_at })
    expect(revisions(plan.id)).toEqual(before)
  })

  it('is on a live #plan only: another kind, a card in the bin, or none is a 404, and the bin’s row is as it was', async () => {
    const id = await account()
    expect((await mark((await card(id, 'NOTE')).id, true)).status).toBe(404)
    const plan = await card(id, 'PLAN', { direction: 'LONG' })
    await app.request(`/api/cards/${plan.id}`, { method: 'DELETE' })
    // The press that would flip what the row holds (it is born on since item 28 — D-1051), refused: the row as it was.
    expect((await mark(plan.id, plan.show_on_chart === 0)).status).toBe(404)
    expect(row(plan.id)).toMatchObject({ show_on_chart: plan.show_on_chart })
    expect((await mark('00000000-0000-4000-8000-999999999999', true)).status).toBe(404)
  })

  it('is in no card save: a create or a patch naming it is refused', async () => {
    const id = await account()
    const plan = await card(id, 'PLAN', { direction: 'LONG' })
    expect((await send(`/api/cards/${plan.id}`, 'PATCH', { show_on_chart: 1 })).status).toBe(400)
    expect((await send('/api/cards', 'POST', { account_id: id, kind: 'PLAN', body: 'x', show_on_chart: 1 })).status).toBe(400)
  })
})
