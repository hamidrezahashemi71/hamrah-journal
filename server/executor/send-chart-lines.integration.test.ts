import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { formatHeartbeat } from '../../shared/executor/protocol.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { insertExecutorOrder, listAllExecutorOrders } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { listAllChartLines, setChartLines, setPlanLevelLines } from '../repository/plan-chart.ts'
import { addSimPlayer } from '../repository/sim-players.ts'
import { pauseFrom } from '../test-support/day-pause.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import type { ExecutorDeps } from './service.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **The send's one write on the chart's state — the order path's only CHART-1 change** (the plan's §5, commit 11; D-1135).
 * `chart_lines` rides the send's body: ABSENT writes nothing; a present object writes the plan's two level lines — `{
 * false, false }` included — **inside `send()`'s own transaction, after every check**, and changes no check. A send
 * refused for ANY reason (a gate, bad input, a doubt, the pause's S6, no plan) writes nothing; a throw on either write
 * leaves neither. The EA plays nothing here: the request folder is a temp folder, never his (rule 18).
 *
 * Red-proofs, each against this file alone: the write moved before the gates; the write made when `chart_lines` is
 * absent; `{ false, false }` not written; the three price lines clobbered; the write moved outside the transaction.
 */
const LOGIN = 96_440
const TOKEN = 'h4mr4h-t0ken-0123456789'
const NOW = new Date((NOON - 180 * 60) * 1000) // noon on the broker's clock (UTC+3)
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30', invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 413_500 } as const

let temp: TempDb
let folder: string
let files: ExecFiles
let accountId: string
let judged: JudgedDay | null

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-send-lines-'))
  files = createExecFiles({ folder, override: true })
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write(TOKEN)
  const guard = facts()
  judged = { accountId, facts: guard, evaluation: evaluate(guard, []), deals: [deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })], dealsAtMs: NOW.getTime(), atMs: NOW.getTime() }
  const beat = path.join(folder, `heartbeat-${String(LOGIN)}.txt`)
  fs.writeFileSync(beat, formatHeartbeat({ login: LOGIN, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.02' }, '2026-10-12T12:00:00'))
  const at = new Date(NOW.getTime() - 5_000)
  fs.utimesSync(beat, at, at)
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

const deps = (): ExecutorDeps & { files: ExecFiles; token: ReturnType<typeof createExecutorTokenStore> } => {
  let serial = 0
  return {
    db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged, now: () => NOW,
    randomBytes: () => { serial += 1; return Uint8Array.from([serial, 1, 2, 3, 4, 5, 6, 7]) },
  }
}
const app = () => new Hono().route('/api/executor', executorRoutes({ ...deps(), quotes: NO_QUOTES, terminal: flatTerminal(LOGIN) }))
const plan = (more: Partial<Card> = {}): Card => createCard(temp.db, makeCard(accountId, { ...PLAN, ...more }), BY_OWNER)
const sendIt = (id: string, body: Record<string, unknown>) =>
  app().request(`/api/executor/plans/${id}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const requests = (): string[] => fs.readdirSync(folder).filter((name) => name.startsWith('req-'))
/** The plan's row as (entry, stop, target, cancel, invalidation) — or none. */
const rowOf = (id: string): readonly number[] | null => {
  const row = listAllChartLines(temp.db).find((one) => one.card_id === id)
  return row === undefined ? null : [row.show_entry, row.show_stop, row.show_target, row.show_cancel, row.show_invalidation]
}
const BOTH = { cancel: true, invalidation: true } as const
/** A UTC stamp, as the table's `set_at` must be. */
const SET_AT = NOW.toISOString()
/** The ✖ the refusal answered, by its gate. */
const reasonOf = async (response: Response, gate: string): Promise<unknown> =>
  ((await response.json()) as { verdict: { rows: { gate: string; reason: unknown }[] } }).verdict.rows.find((row) => row.gate === gate)?.reason

describe('an accepted send', () => {
  it('writes the two lines he ticked, with its order — the price lines at their defaults', async () => {
    const id = plan().id
    // No cancel level here: this harness has no Bid, and a price condition needs one — the dialog offers C only with a level.
    const response = await sendIt(id, { chart_lines: { cancel: true, invalidation: false } })
    expect(response.status).toBe(201)
    expect(listAllExecutorOrders(temp.db)).toHaveLength(1)
    expect(rowOf(id)).toEqual([1, 1, 1, 1, 0])
  })

  it('writes nothing when `chart_lines` is absent — every caller that never sends it', async () => {
    const id = plan().id
    expect((await sendIt(id, {})).status).toBe(201)
    expect(rowOf(id)).toBeNull()
  })

  it('leaves a row already there untouched when `chart_lines` is absent', async () => {
    const id = plan().id
    setChartLines(temp.db, id, { entry: false, stop: true, target: true }, () => false, SET_AT)
    temp.db.prepare('UPDATE plan_chart_lines SET show_cancel = 1 WHERE card_id = ?').run(id)
    expect((await sendIt(id, {})).status).toBe(201)
    expect(rowOf(id)).toEqual([0, 1, 1, 1, 0])
  })

  it('writes `{ false, false }` too: a row he had ticked goes back to its defaults, and the row with it', async () => {
    const id = plan().id
    temp.db.prepare('INSERT INTO plan_chart_lines (card_id, show_entry, show_stop, show_target, set_at, show_cancel, show_invalidation) VALUES (?, 1, 1, 1, ?, 1, 1)').run(id, SET_AT)
    expect((await sendIt(id, { chart_lines: { cancel: false, invalidation: false } })).status).toBe(201)
    expect(rowOf(id)).toBeNull()
  })

  it('keeps his three price lines as they were — only the two level lines are the send’s', async () => {
    const id = plan().id
    setChartLines(temp.db, id, { entry: false, stop: true, target: true }, () => false, SET_AT)
    expect((await sendIt(id, { chart_lines: BOTH })).status).toBe(201)
    expect(rowOf(id)).toEqual([0, 1, 1, 1, 1])
  })

  it('refuses a body whose lines are not two flags, and writes nothing', async () => {
    const id = plan().id
    expect((await sendIt(id, { chart_lines: { cancel: 'yes', invalidation: false } })).status).toBe(400)
    expect((await sendIt(id, { chart_lines: { cancel: true } })).status).toBe(400)
    expect(listAllExecutorOrders(temp.db)).toEqual([])
    expect(rowOf(id)).toBeNull()
  })
})

describe('a mechanical (twin) account', () => {
  // data-integrity-reviewer's note 2 on commit 11: a twin can hold a login, so its plan's send reaches the write.
  it('writes no lines for its plan — the player’s record never carries his wish; his own plan’s are written', () => {
    const his = createAccount(temp.db, makeAccount({ name: 'Sim', account_type: 'SIM', mt5_account_number: null, currency: 'USD' })).id
    const twin = createAccount(temp.db, makeAccount({ name: 'Mechanical · Sim', account_type: 'SIM', mt5_account_number: LOGIN + 500_000, currency: 'USD' })).id
    const card = createCard(temp.db, makeCard(twin, PLAN), BY_OWNER) // written before it is a twin's: its own refusal would stop it
    addSimPlayer(temp.db, 'SIM', { account_id: twin, of_account_id: his, is_on: false, switched_at: INSTANT, created_at: INSTANT })
    setPlanLevelLines(temp.db, card, BOTH, SET_AT)
    expect(rowOf(card.id)).toBeNull()
    const own = plan()
    setPlanLevelLines(temp.db, own, BOTH, SET_AT)
    expect(rowOf(own.id)).toEqual([1, 1, 1, 1, 1])
  })
})

describe('the other sends never carry the lines', () => {
  it('a replace’s body refuses `chart_lines` (its second send passes none — a ticked send then a replace keeps its flags), and the dialog’s read takes none', async () => {
    const id = plan().id
    const replace = await app().request('/api/executor/orders/wrns80gb/replace', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chart_lines: BOTH }) })
    expect(replace.status).toBe(400)
    const without = await app().request('/api/executor/orders/wrns80gb/replace', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    expect(without.status, 'the same request without the lines reaches the route: refused for the lines alone').toBe(404)
    const read = await app().request(`/api/executor/plans/${id}/preflight?chart_lines=1`)
    expect(read.status).toBe(400)
    expect((await app().request(`/api/executor/plans/${id}/preflight`)).status).toBe(200)
    expect(listAllChartLines(temp.db)).toEqual([])
  })

  it('the dialog’s read answers the two flags as stored, so a resend opens on them', async () => {
    const id = plan().id
    expect((await sendIt(id, { chart_lines: { cancel: false, invalidation: true } })).status).toBe(201)
    const read = (await (await app().request(`/api/executor/plans/${id}/preflight`)).json()) as { chart_lines: unknown }
    expect(read.chart_lines).toEqual({ cancel: false, invalidation: true })
  })
})

describe('a refused send writes nothing — for every reason', () => {
  const nothing = (id: string): void => {
    expect(listAllExecutorOrders(temp.db)).toEqual([])
    expect(requests()).toEqual([])
    expect(rowOf(id)).toBeNull()
  }

  it('a gate: the account’s switch off', async () => {
    const id = plan().id
    saveExecRules(temp.db, accountId, { executor_enabled: 0, plan_lapse_minutes: 60 }, INSTANT)
    const response = await sendIt(id, { chart_lines: BOTH })
    expect(response.status).toBe(409)
    expect(((await response.json()) as { verdict: { sendable: boolean } }).verdict.sendable).toBe(false)
    nothing(id)
  })

  it('a doubt: its own order MetaTrader answered unclearly (EXEC-SENT-1, S7)', async () => {
    const id = plan().id
    const doubt: ExecutorOrder = insertExecutorOrder(temp.db, {
      id: 'wrns80gb', account_id: accountId, plan_card_id: id, login: LOGIN, status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, risk_minor: 5_000,
      expires_broker: '2026-10-12T13:00:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null,
      doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED', ended_broker: '2026-10-12T12:01:00', ended_cause: null,
      expires_at: '2026-10-12T10:00:00.000Z', replaces: null, last_ack_n: 1, created_at: NOW.toISOString(), updated_at: NOW.toISOString(),
    })
    const response = await sendIt(id, { chart_lines: BOTH })
    expect(response.status).toBe(409)
    expect(await reasonOf(response, 'S7'), 'refused for the doubt').toMatchObject({ key: 'plan-unknown', order: doubt.id })
    expect(listAllExecutorOrders(temp.db).map((order) => order.id)).toEqual([doubt.id])
    expect(requests()).toEqual([])
    expect(rowOf(id)).toBeNull()
  })

  it('the pause: S6 «paused» (PAUSE-1)', async () => {
    const id = plan().id
    pauseFrom(temp.db, accountId, NOW, new Date(NOW.getTime() + 1_800_000))
    const response = await sendIt(id, { chart_lines: BOTH })
    expect(response.status).toBe(409)
    expect(await reasonOf(response, 'S6'), 'refused for the pause').toMatchObject({ key: 'paused' })
    nothing(id)
  })

  it('bad input: a cancel level finer than the symbol’s', async () => {
    const id = plan().id
    expect((await sendIt(id, { cancel_price: '4140.505', chart_lines: BOTH })).status).toBe(400)
    nothing(id)
  })

  it('no such plan', async () => {
    expect((await sendIt('11111111-1111-4111-8111-0000000000ff', { chart_lines: BOTH })).status).toBe(404)
    expect(listAllChartLines(temp.db)).toEqual([])
  })
})

describe('one transaction: a throw on either write leaves neither', () => {
  it('the lines’ write refused: no order, no file, no row', async () => {
    const id = plan().id
    temp.db.exec("CREATE TRIGGER refuse_lines BEFORE INSERT ON plan_chart_lines BEGIN SELECT RAISE(ABORT, 'refused by the test'); END")
    expect((await sendIt(id, { chart_lines: BOTH })).status).toBe(500)
    expect(listAllExecutorOrders(temp.db)).toEqual([])
    expect(requests()).toEqual([])
    expect(rowOf(id)).toBeNull()
  })

  it('the order’s write refused: no row', async () => {
    const id = plan().id
    temp.db.exec("CREATE TRIGGER refuse_order BEFORE INSERT ON executor_orders BEGIN SELECT RAISE(ABORT, 'refused by the test'); END")
    expect((await sendIt(id, { chart_lines: BOTH })).status).toBe(500)
    expect(rowOf(id)).toBeNull()
  })
})
