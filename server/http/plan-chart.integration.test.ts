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

/**
 * **«پنل پلن‌ها»'s three switches, through the real route** (UX-11 item 3, migration 0081, D-1067, D-1068): which of a
 * plan's lines the chart draws, written with the plan's own switch in one transaction — not a card edit; the whole set,
 * strict; nothing left of the plan drawn is the plan off, judged on the lines the plan HAS (data-integrity-reviewer's
 * finding 2); a row only while a line differs from its default; the answer is what is stored; the open plans carry each
 * plan's lines. Red-proof, against this file alone: `drawsNothing` judged on the three booleans alone — the entry-only
 * and the prep plan stay on, the third case red.
 */
describe('«پنل پلن‌ها»’s line switches', () => {
  const FULL = { symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 335_842, stop_price_scaled: 335_210, target_price_scaled: 337_130, volume_lots_hundredths: 150, risk_pct_bp: 100, risk_input_mode: 'PERCENT' }
  const ALL = { entry: true, stop: true, target: true }
  const lines = (id: string, entry: boolean, stop: boolean, target: boolean) => send(`/api/cards/${id}/chart-lines`, 'PUT', { entry, stop, target })
  const stored = (id: string): unknown => temp.db.prepare('SELECT show_entry, show_stop, show_target, set_at FROM plan_chart_lines WHERE card_id = ?').get(id)
  const openPlan = async (accountId: string, id: string): Promise<unknown> =>
    ((await (await app.request(`/api/accounts/${accountId}/open-plans`)).json()) as (Card & { chart_lines: unknown })[]).find((plan) => plan.id === id)?.chart_lines

  it('draws the lines he leaves on, with the plan’s switch on, as no card edit — and answers what is stored', async () => {
    const id = await account()
    const plan = await card(id, 'PLAN', FULL)
    const before = revisions(plan.id)
    clock = new Date('2026-11-11T11:05:00+03:30')
    expect(await (await lines(plan.id, false, false, true)).json()).toEqual({ show_on_chart: 1, chart_lines: { entry: false, stop: false, target: true } })
    expect(stored(plan.id)).toEqual({ show_entry: 0, show_stop: 0, show_target: 1, set_at: '2026-11-11T07:35:00.000Z' })
    expect(row(plan.id)).toEqual({ show_on_chart: 1, updated_at: plan.updated_at })
    expect(revisions(plan.id)).toEqual(before)
    expect(await openPlan(id, plan.id)).toEqual({ entry: false, stop: false, target: true })
  })

  it('keeps no row once every line is on again, and the open plans read the defaults', async () => {
    const id = await account()
    const plan = await card(id, 'PLAN', FULL)
    expect(await openPlan(id, plan.id)).toEqual(ALL)
    await lines(plan.id, true, false, true)
    expect(await (await lines(plan.id, true, true, true)).json()).toEqual({ show_on_chart: 1, chart_lines: ALL })
    expect(stored(plan.id)).toBeUndefined()
    expect(await openPlan(id, plan.id)).toEqual(ALL)
  })

  it('takes the plan off the chart when nothing of it is left drawn — judged on the lines it has — its lines back to on', async () => {
    const id = await account()
    const full = await card(id, 'PLAN', FULL)
    await lines(full.id, true, false, true)
    expect(await (await lines(full.id, false, false, false)).json()).toEqual({ show_on_chart: 0, chart_lines: ALL })
    expect(stored(full.id)).toBeUndefined()
    expect(row(full.id)).toMatchObject({ show_on_chart: 0 }) // the row itself, not only the answer (the reviewer's note 1)
    // An entry-only plan with its entry off, and a prep plan with both of its ≈ lines off: nothing of either is drawn.
    const entryOnly = await card(id, 'PLAN', { symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 335_842 })
    expect(await (await lines(entryOnly.id, false, true, true)).json()).toEqual({ show_on_chart: 0, chart_lines: ALL })
    expect(stored(entryOnly.id)).toBeUndefined()
    expect(row(entryOnly.id)).toMatchObject({ show_on_chart: 0 })
    const prep = await card(id, 'PLAN', { symbol: 'XAUUSD', direction: 'SHORT', body: 'ورود ≈ 4170.40\nاستاپ ≈ 4175.00' })
    expect(await (await lines(prep.id, false, false, true)).json()).toEqual({ show_on_chart: 0, chart_lines: ALL })
    expect(row(prep.id)).toMatchObject({ show_on_chart: 0 })
    // One ≈ line left on: the plan stays on with it.
    expect(await (await lines(prep.id, true, false, true)).json()).toEqual({ show_on_chart: 1, chart_lines: { entry: true, stop: false, target: true } })
  })

  it('keeps his set while the card’s icon turns the plan off and on again', async () => {
    const id = await account()
    const plan = await card(id, 'PLAN', FULL)
    await lines(plan.id, true, false, true)
    expect(await (await mark(plan.id, false)).json()).toEqual({ show_on_chart: 0 })
    expect(stored(plan.id)).toMatchObject({ show_entry: 1, show_stop: 0, show_target: 1 })
    await mark(plan.id, true)
    expect(await openPlan(id, plan.id)).toEqual({ entry: true, stop: false, target: true })
  })

  it('never touches a plan’s two level lines (0089): with C or I on, every price line on again — or the plan off — keeps its row', async () => {
    const id = await account()
    // Each flag on its own (data-integrity-reviewer on the diff: the I term was not pinned).
    for (const [column, on] of [['show_cancel', { show_cancel: 1, show_invalidation: 0 }], ['show_invalidation', { show_cancel: 0, show_invalidation: 1 }]] as const) {
      const plan = await card(id, 'PLAN', FULL)
      const five = (): unknown => temp.db.prepare('SELECT show_entry, show_stop, show_target, show_cancel, show_invalidation FROM plan_chart_lines WHERE card_id = ?').get(plan.id)
      await lines(plan.id, true, false, true)
      // Nothing writes C or I before the send dialog's checkbox (CHART-1's commit 11): put in as that send would leave it.
      temp.db.prepare(`UPDATE plan_chart_lines SET ${column} = 1 WHERE card_id = ?`).run(plan.id)
      await lines(plan.id, true, true, true)
      expect(five(), column).toEqual({ show_entry: 1, show_stop: 1, show_target: 1, ...on })
      expect(await (await lines(plan.id, false, false, false)).json()).toEqual({ show_on_chart: 0, chart_lines: ALL })
      expect(five(), column).toEqual({ show_entry: 1, show_stop: 1, show_target: 1, ...on })
      temp.db.prepare(`UPDATE plan_chart_lines SET ${column} = 0 WHERE card_id = ?`).run(plan.id)
      await lines(plan.id, true, true, true)
      expect(five(), column).toBeUndefined() // every one of the five at its default: no row, one state one shape
    }
  })

  it('is on a live #plan only: another kind, a card in the bin, or none is a 404, and nothing is written', async () => {
    const id = await account()
    const note = await card(id, 'NOTE')
    expect((await lines(note.id, true, false, true)).status).toBe(404)
    const plan = await card(id, 'PLAN', FULL)
    await app.request(`/api/cards/${plan.id}`, { method: 'DELETE' })
    expect((await lines(plan.id, true, false, true)).status).toBe(404)
    expect(row(plan.id)).toMatchObject({ show_on_chart: plan.show_on_chart })
    expect(stored(plan.id)).toBeUndefined()
    expect((await lines('00000000-0000-4000-8000-999999999999', true, false, true)).status).toBe(404)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM plan_chart_lines').get()).toEqual({ n: 0 })
  })

  it('takes the whole set and nothing else: a missing line, a word for a boolean or an extra key is refused', async () => {
    const plan = await card(await account(), 'PLAN', FULL)
    expect((await send(`/api/cards/${plan.id}/chart-lines`, 'PUT', { entry: true, stop: false })).status).toBe(400)
    expect((await send(`/api/cards/${plan.id}/chart-lines`, 'PUT', { entry: true, stop: 'no', target: true })).status).toBe(400)
    expect((await send(`/api/cards/${plan.id}/chart-lines`, 'PUT', { entry: true, stop: false, target: true, cancel: true })).status).toBe(400)
    expect(stored(plan.id)).toBeUndefined()
  })
})
