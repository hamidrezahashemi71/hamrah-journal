import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { formatAck, formatHeartbeat, type Ack } from '../../shared/executor/protocol.ts'
import { parseRequest } from '../../shared/executor/protocol-read.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, updateCard } from '../repository/cards.ts'
import { getExecutorOrder, listOrdersOfPlan } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { holdByHand, releaseHandHold } from '../repository/plan-hand-holds.ts'
import { setScenario } from '../repository/scenario-groups.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { pauseFrom } from '../test-support/day-pause.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { ABSENT_TERMINAL_READING, flatTerminal, snapshotOf, terminalReading, type CountingTerminal } from '../test-support/flat-terminal.ts'
import type { TerminalOrder } from '../../shared/schemas/terminal.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { cancelByOwner } from './cancel.ts'
import { createExecutorPass } from './pass.ts'
import type { ReplaceOutcome } from './replace.ts'
import type { ExecutorDeps } from './service.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **A live order's conditions changed by one press** (UX-11 item 11, his ruling of 13:20; UX-11A2, D-1036) — the
 * journal's side; the EA is played by this file in a temp folder, never his MetaTrader folder (rule 18). The live
 * guard's fixture day, broker UTC+3; the order placed at noon expires at 13:00, and he moves it to 15:00.
 *
 * - judged as a send with this order set aside — a ✖ writes nothing and the order stays;
 * - then his cancel (OWNER), then — once the order is REMOVED and a deals read after its end names none of it — the
 *   same plan sent again at his time, the new row naming the one it replaced;
 * - never after a fill; nothing sent when the cancel is not answered in time; the second half refused says so.
 *
 * Red-proofed against this file alone: the second half sent with no `replaces`; the order not set aside at step 1 (S7
 * refuses every change); the wait not stopped by his second cancel (R14, EXEC-CANCEL-1).
 */
const LOGIN = 96_440
const TOKEN = 'h4mr4h-t0ken-0123456789'
const NOW = new Date((NOON - 180 * 60) * 1000) // noon on the broker's clock
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const
const WAIT = { pollMs: 10, maxMs: 3_000 }

let temp: TempDb
let folder: string
let files: ExecFiles
let now: Date
let judged: JudgedDay | null
let accountId: string
let terminal: CountingTerminal

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-replace-'))
  files = createExecFiles({ folder, override: true })
  now = NOW
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write(TOKEN)
  judged = judgedOf(facts())
  terminal = flatTerminal(LOGIN)
  fs.writeFileSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), formatHeartbeat({ login: LOGIN, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.01' }, '2026-10-12T12:00:00'))
  const beat = new Date(NOW.getTime() - 5_000)
  fs.utimesSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), beat, beat)
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

function judgedOf(guard: GuardFacts, atMs = now.getTime(), dealt: readonly number[] = []): JudgedDay {
  const opening = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })
  return { accountId, facts: guard, evaluation: evaluate(guard, []), deals: [opening, ...dealt.map((order) => ({ ...opening, order }))], dealsAtMs: atMs, atMs }
}

const deps = (): ExecutorDeps & { files: ExecFiles; token: ReturnType<typeof createExecutorTokenStore>; quotes: typeof NO_QUOTES; terminal: CountingTerminal; replaceWait: typeof WAIT } => {
  let serial = 0
  return {
    db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged, now: () => now,
    randomBytes: () => { serial += 1; return Uint8Array.from([serial, 9, 2, 3, 4, 5, 6, 7]) }, quotes: NO_QUOTES, terminal, replaceWait: WAIT,
  }
}
const app = () => new Hono().route('/api/executor', executorRoutes(deps()))
const json = (body: Record<string, string>) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const requests = (): string[] => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).sort()
const blank = { position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null } as const
const answer = (id: string, n: number, ack: Partial<Ack> & Pick<Ack, 'status'>): void => {
  fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${id}-${String(n)}.txt`), formatAck({ ...blank, order: null, id, at_broker: '2026-10-12T12:00:05', ...ack }))
}
const tick = (): void => { createExecutorPass({ ...deps(), report: () => undefined }).tick() }

/** A plan sent and answered PLACED, expiring at 13:00 broker. */
async function placed(): Promise<ExecutorOrder> {
  const plan = createCard(temp.db, makeCard(accountId, PLAN), BY_OWNER)
  const response = await app().request(`/api/executor/plans/${plan.id}/send`, { method: 'POST', ...json({}) })
  expect(response.status).toBe(201)
  const order = (await response.json()) as ExecutorOrder
  answer(order.id, 1, { status: 'PLACED', order: '385816903', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
  tick()
  return getExecutorOrder(temp.db, order.id) ?? order
}

/** His press, left running while the EA (this file) answers — the cancel's request is waited for, then `act` plays the EA. */
async function press(order: ExecutorOrder, body: Record<string, string>, act: (cancelId: string) => void): Promise<{ status: number; body: ReplaceOutcome }> {
  const pending = app().request(`/api/executor/orders/${order.id}/replace`, { method: 'POST', ...json(body) })
  await expect.poll(() => getExecutorOrder(temp.db, order.id)?.cancel_id ?? null).not.toBeNull()
  act(getExecutorOrder(temp.db, order.id)?.cancel_id ?? '')
  const response = await pending
  return { status: response.status, body: (await response.json()) as ReplaceOutcome }
}

/** The EA removes the order; the pass reads it at noon; the guard's next read, two seconds on, names no deal of it. */
const removed = (order: ExecutorOrder, guard: GuardFacts = facts()) => (): void => {
  answer(order.id, 2, { status: 'REMOVED', order: '385816903' })
  tick()
  now = new Date(NOW.getTime() + 2_000)
  judged = judgedOf(guard, now.getTime())
}

/** The firm's open-risk limit at 0.60 % → 60.00: room for the plan's 52.00, none for a second order of its size (D-1209). */
const PROP = (): GuardFacts => facts({ settings: { prop_open_risk_max_bp: 60 } })
/** The placed order as MetaTrader lists it while it waits — this plan's own. */
const OWN_IN_METATRADER: TerminalOrder = {
  ticket: 'ORDER:385816903', pending_type: 'BUY_LIMIT', trigger_scaled: null, symbol: 'XAUUSD', direction: 'LONG',
  volume_lots_hundredths: 5, price_scale: 100, entry_scaled: 415_000, stop_scaled: 414_000, target_scaled: 417_000,
}

describe('a change of a live order’s conditions', () => {
  it('a plan given a second target since its send is refused before the cancel — its live order stays (PLAN-PARTS-2)', async () => {
    const order = await placed()
    updateCard(temp.db, order.plan_card_id ?? '', { target2_price_scaled: 418_000, part1_lots_hundredths: 3 }, INSTANT, BY_OWNER)
    expect((await app().request(`/api/executor/orders/${order.id}/replace?until=15:00`)).status).toBe(400)
    const response = await app().request(`/api/executor/orders/${order.id}/replace`, { method: 'POST', ...json({ until: '15:00' }) })
    expect(response.status).toBe(400)
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'PLACED', cancel_id: null })
    expect(requests()).toHaveLength(1)
  })

  it('a second target saved while the change waits is not sent: his press was on a one-target order (PLAN-PARTS-2, D-1238)', async () => {
    const order = await placed()
    const failed = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { body } = await press(order, { until: '15:00' }, () => {
      updateCard(temp.db, order.plan_card_id ?? '', { target2_price_scaled: 418_000, part1_lots_hundredths: 3 }, INSTANT, BY_OWNER)
      removed(order)()
    })
    expect(body.outcome).toBe('not-sent')
    expect(listOrdersOfPlan(temp.db, order.plan_card_id ?? '').map((one) => one.status)).toEqual(['REMOVED'])
    expect(requests(), 'the send and its cancel').toHaveLength(2)
    expect(failed, 'refused, not stopped by the table').not.toHaveBeenCalled()
    failed.mockRestore()
  })

  it('one half is never replaced, though its plan has been edited to one target since (PLAN-PARTS-2, D-1238)', async () => {
    const plan = createCard(temp.db, makeCard(accountId, { ...PLAN, target2_price_scaled: 418_000, part1_lots_hundredths: 3 }), BY_OWNER)
    expect((await app().request(`/api/executor/plans/${plan.id}/send`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status).toBe(201)
    const [two, one] = listOrdersOfPlan(temp.db, plan.id)
    if (one === undefined || two === undefined) throw new Error('not a pair')
    temp.db.prepare(`UPDATE executor_orders SET status = 'PLACED', order_ticket = 'ORDER:1', last_ack_n = 1 WHERE id = ?`).run(two.id)
    temp.db.prepare(`UPDATE executor_orders SET status = 'REMOVED', ended_broker = '2026-10-12T12:01:00', last_ack_n = 1 WHERE id = ?`).run(one.id)
    updateCard(temp.db, plan.id, { target2_price_scaled: null, part1_lots_hundredths: null }, INSTANT, BY_OWNER)
    expect((await app().request(`/api/executor/orders/${two.id}/replace?until=15:00`)).status).toBe(400)
    const pressed = await app().request(`/api/executor/orders/${two.id}/replace`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ until: '15:00' }) })
    expect([pressed.status, await pressed.text()]).toEqual([400, expect.stringContaining('one half')])
    expect(getExecutorOrder(temp.db, two.id)).toMatchObject({ status: 'PLACED', cancel_id: null })
    expect(requests(), 'the two halves, and nothing more').toHaveLength(2)
  })

  it('cancels it and sends the same plan again at his time — the new row naming the one it replaced', async () => {
    const order = await placed()
    const { status, body } = await press(order, { until: '15:00' }, removed(order))
    expect(status).toBe(201)
    if (body.outcome !== 'sent') throw new Error(`not sent: ${body.outcome}`)
    expect(body.order).toMatchObject({ status: 'SENT', replaces: order.id, expires_broker: '2026-10-12T15:00:00', expires_at: '2026-10-12T12:00:00.000Z' })
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'REMOVED', cancel_reason: 'OWNER' })
    const [, cancel, again] = requests().map((name) => parseRequest(fs.readFileSync(path.join(folder, name), 'utf8')))
    expect(requests()).toHaveLength(3)
    expect([cancel?.op, again?.op]).toEqual(expect.arrayContaining(['CANCEL', 'PLACE']))
    expect(listOrdersOfPlan(temp.db, order.plan_card_id ?? '').map((one) => one.id)).toEqual([body.order.id, order.id])
  })

  it('reads MetaTrader’s waiting list at the press, and again after the wait, before the second send (RISK-FRAME-1 session 2, D-1209)', async () => {
    const order = await placed()
    const before = terminal.reads()
    expect((await app().request(`/api/executor/orders/${order.id}/replace?until=15:00`)).status).toBe(200)
    expect(terminal.reads() - before).toBe(1)
    const { body } = await press(order, { until: '15:00' }, removed(order))
    expect(body.outcome).toBe('sent')
    expect(terminal.reads() - before).toBe(3)
  })

  it('its own old order, still waiting in MetaTrader at the press, is never counted against the open-risk limit (D-1209)', async () => {
    const order = await placed()
    judged = judgedOf(PROP())
    terminal = flatTerminal(LOGIN, { orders: [OWN_IN_METATRADER] })
    const { status, body } = await press(order, { until: '15:00' }, removed(order, PROP()))
    expect(status).toBe(201)
    expect(body.outcome).toBe('sent')
  })

  it('MetaTrader not read at the press: refused at its first half — no cancel written, the order live as it was (D-1209)', async () => {
    const order = await placed()
    judged = judgedOf(PROP())
    terminal = terminalReading(() => ABSENT_TERMINAL_READING)
    const response = await app().request(`/api/executor/orders/${order.id}/replace`, { method: 'POST', ...json({ until: '15:00' }) })
    expect(response.status).toBe(409)
    expect(((await response.json()) as { verdict: { rows: { gate: string; reason: { key: string } }[] } }).verdict.rows.find((row) => row.gate === 'S5')?.reason.key).toBe('pending-unread')
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'PLACED', cancel_id: null })
    expect(requests()).toHaveLength(1)
  })

  it('MetaTrader read at the press and gone after the wait: the second half is refused, nothing sent (scope-warden’s case)', async () => {
    const order = await placed()
    judged = judgedOf(PROP())
    let gone = false
    terminal = terminalReading(() => (gone ? ABSENT_TERMINAL_READING : snapshotOf(LOGIN)))
    const { status, body } = await press(order, { until: '15:00' }, () => { gone = true; removed(order, PROP())() })
    expect(status).toBe(200)
    if (body.outcome !== 'second-refused') throw new Error(`not refused: ${body.outcome}`)
    expect(body.verdict.rows.find((row) => row.gate === 'S5')?.reason).toEqual({ key: 'pending-unread' })
    expect(listOrdersOfPlan(temp.db, order.plan_card_id ?? '').map((one) => one.id)).toEqual([order.id])
    expect(requests()).toHaveLength(2) // the place and its cancel — no second place
  })

  it('a ✖ at the press writes nothing — the order stays live, uncancelled', async () => {
    const order = await placed()
    const response = await app().request(`/api/executor/orders/${order.id}/replace`, { method: 'POST', ...json({ until: '11:30' }) })
    expect(response.status).toBe(409)
    expect(((await response.json()) as { conditions: { rows: { reason: { key: string } }[] } }).conditions.rows[0]?.reason.key).toBe('time-before-now')
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'PLACED', cancel_id: null })
    expect(requests()).toHaveLength(1)
  })

  it('its plan marked «دستی گذاشتم», or an alternative of it filled: refused at the press — no cancel, the order live as it was (D-1273)', async () => {
    const order = await placed()
    const planId = order.plan_card_id ?? ''
    const s7 = async (): Promise<unknown> => {
      const response = await app().request(`/api/executor/orders/${order.id}/replace`, { method: 'POST', ...json({ until: '15:00' }) })
      expect(response.status).toBe(409)
      return ((await response.json()) as { verdict: { rows: { gate: string; reason: unknown }[] } }).verdict.rows.find((row) => row.gate === 'S7')?.reason
    }
    holdByHand(temp.db, planId, NOW.toISOString())
    expect(await s7()).toEqual({ key: 'by-hand' })
    releaseHandHold(temp.db, planId, NOW.toISOString())
    const other = createCard(temp.db, makeCard(accountId, { ...PLAN, mt5_ticket: 'POSITION:9' }), BY_OWNER)
    setScenario(temp.db, planId, other.id, { newId: () => testId('group'), at: INSTANT })
    expect(await s7()).toEqual({ key: 'sibling-filled' })
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'PLACED', cancel_id: null })
    expect(requests()).toHaveLength(1)
  })

  it('its plan holding a ticket, or an alternative held by hand: refused at the press — no cancel, the order live; released, it goes through (D-1274)', async () => {
    const order = await placed()
    const planId = order.plan_card_id ?? ''
    const refusedAs = async (): Promise<unknown> => {
      const response = await app().request(`/api/executor/orders/${order.id}/replace`, { method: 'POST', ...json({ until: '15:00' }) })
      expect(response.status).toBe(409)
      expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'PLACED', cancel_id: null })
      expect(requests()).toHaveLength(1)
      return ((await response.json()) as { verdict: { rows: { gate: string; reason: unknown }[] } }).verdict.rows.find((row) => row.gate === 'S7')?.reason
    }
    const other = createCard(temp.db, makeCard(accountId, { ...PLAN }), BY_OWNER)
    setScenario(temp.db, planId, other.id, { newId: () => testId('group'), at: INSTANT })
    holdByHand(temp.db, other.id, NOW.toISOString())
    expect(await refusedAs()).toEqual({ key: 'sibling-by-hand' })
    releaseHandHold(temp.db, other.id, NOW.toISOString())
    const ticket = temp.db.prepare('UPDATE cards SET mt5_ticket = ? WHERE id = ?')
    ticket.run('ORDER:77', planId)
    expect(await refusedAs()).toEqual({ key: 'ticketed' })
    ticket.run(null, planId)
    expect((await press(order, { until: '15:00' }, removed(order))).body.outcome).toBe('sent')
  })

  it('a ticket linked to the plan while the change waits: the second half is refused, nothing sent (D-1274)', async () => {
    const order = await placed()
    const { status, body } = await press(order, { until: '15:00' }, () => {
      temp.db.prepare('UPDATE cards SET mt5_ticket = ? WHERE id = ?').run('ORDER:77', order.plan_card_id)
      removed(order)()
    })
    expect(status).toBe(200)
    if (body.outcome !== 'second-refused') throw new Error(`not refused: ${body.outcome}`)
    expect(body.verdict.rows.find((row) => row.gate === 'S7')?.reason).toEqual({ key: 'ticketed' })
    expect(requests(), 'the send and its cancel').toHaveLength(2)
  })

  it('an alternative held by hand while the change waits: the second half is refused, nothing sent (D-1274)', async () => {
    const order = await placed()
    const other = createCard(temp.db, makeCard(accountId, { ...PLAN }), BY_OWNER)
    setScenario(temp.db, order.plan_card_id ?? '', other.id, { newId: () => testId('group'), at: INSTANT })
    const { status, body } = await press(order, { until: '15:00' }, () => { holdByHand(temp.db, other.id, NOW.toISOString()); removed(order)() })
    expect(status).toBe(200)
    if (body.outcome !== 'second-refused') throw new Error(`not refused: ${body.outcome}`)
    expect(body.verdict.rows.find((row) => row.gate === 'S7')?.reason).toEqual({ key: 'sibling-by-hand' })
    expect(requests(), 'the send and its cancel').toHaveLength(2)
  })

  it('«دستی گذاشتم» pressed while the change waits: the second half is refused, nothing sent (D-1273)', async () => {
    const order = await placed()
    const { status, body } = await press(order, { until: '15:00' }, () => { holdByHand(temp.db, order.plan_card_id ?? '', NOW.toISOString()); removed(order)() })
    expect(status).toBe(200)
    if (body.outcome !== 'second-refused') throw new Error(`not refused: ${body.outcome}`)
    expect(body.verdict.rows.find((row) => row.gate === 'S7')?.reason).toEqual({ key: 'by-hand' })
    expect(requests(), 'the send and its cancel').toHaveLength(2)
  })

  it('a time too near for its own wait is refused at the press — nothing written, the order still live (the reviewer’s M1)', async () => {
    const order = await placed()
    const response = await app().request(`/api/executor/orders/${order.id}/replace`, { method: 'POST', ...json({ minutes: '5' }) })
    expect(response.status).toBe(409)
    expect(((await response.json()) as { conditions: { rows: { reason: { key: string; min_minutes?: number } }[] } }).conditions.rows[0]?.reason).toEqual({ key: 'time-too-soon', min_minutes: 6 })
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'PLACED', cancel_id: null })
    expect(requests()).toHaveLength(1)
  })

  it('a deal of the guard’s read already names it: filled, and nothing is written — no cancel (the reviewer’s m5)', async () => {
    const order = await placed()
    judged = judgedOf(facts(), now.getTime(), [385_816_903])
    const response = await app().request(`/api/executor/orders/${order.id}/replace`, { method: 'POST', ...json({ until: '15:00' }) })
    expect(((await response.json()) as ReplaceOutcome).outcome).toBe('filled')
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'PLACED', cancel_id: null })
    expect(requests()).toHaveLength(1)
  })

  it('filled before its cancel was answered: nothing is sent again', async () => {
    const order = await placed()
    const { status, body } = await press(order, { until: '15:00' }, () => {
      answer(order.id, 2, { status: 'FILLED', order: '385816903', position: '385816903' })
      tick()
    })
    expect([status, body.outcome]).toEqual([200, 'filled'])
    expect(requests()).toHaveLength(2) // the PLACE and the CANCEL — no second PLACE
  })

  it('removed — but a deal of the guard’s read names it (a part fill the EA did not see): nothing is sent again', async () => {
    const order = await placed()
    const { body } = await press(order, { until: '15:00' }, () => {
      answer(order.id, 2, { status: 'REMOVED', order: '385816903' })
      tick()
      now = new Date(NOW.getTime() + 2_000)
      judged = judgedOf(facts(), now.getTime(), [385_816_903])
    })
    expect(body.outcome).toBe('filled')
    expect(requests()).toHaveLength(2)
  })

  it('MetaTrader not answering the cancel in time: nothing is sent, and it says so', async () => {
    const order = await placed()
    const { body } = await press(order, { until: '15:00' }, () => undefined)
    expect(body.outcome).toBe('no-answer')
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'PLACED', cancel_reason: 'OWNER' })
    expect(requests()).toHaveLength(2)
  }, 10_000)

  it('R14 — his second «لغو سفارش» while the change waits (EXEC-CANCEL-1, the reviewer’s MAJOR 3): the order his cancel removed is never sent again', async () => {
    const order = await placed()
    const { status, body } = await press(order, { until: '15:00' }, (first) => {
      // MetaTrader silent on the change's cancel: 15 s on, the face is open again and he presses — a new cancel.
      now = new Date(NOW.getTime() + 15_000)
      expect(cancelByOwner(deps(), getExecutorOrder(temp.db, order.id) ?? order)).toEqual([order.id])
      expect(getExecutorOrder(temp.db, order.id)?.cancel_id).not.toBe(first)
      // His cancel removes the order, and a deals read after its end names none of it — what a change would send on.
      answer(order.id, 2, { status: 'REMOVED', order: '385816903' })
      tick()
      now = new Date(NOW.getTime() + 17_000)
      judged = judgedOf(facts(), now.getTime())
    })
    expect([status, body.outcome]).toEqual([200, 'not-sent'])
    expect(requests().map((name) => parseRequest(fs.readFileSync(path.join(folder, name), 'utf8'))?.op).sort()).toEqual(['CANCEL', 'CANCEL', 'PLACE'])
    expect(listOrdersOfPlan(temp.db, order.plan_card_id ?? '').map((one) => one.status)).toEqual(['REMOVED'])
  })

  it('its own cancel refused with MetaTrader’s code: the answer carries it (0083)', async () => {
    const order = await placed()
    const { body } = await press(order, { until: '15:00' }, (first) => {
      answer(first, 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
      tick()
    })
    expect(body).toEqual({ outcome: 'cancel-refused', code: 'SEND_FAILED', retcode: 10_031 })
  })

  it('removed, but no read of the deals after its end comes (the simulator paused): nothing is sent, and it says which wait ended', async () => {
    const order = await placed()
    const { body } = await press(order, { until: '15:00' }, () => {
      answer(order.id, 2, { status: 'REMOVED', order: '385816903' })
      tick() // the clock stands: the guard's read stays the one from before the end
    })
    expect(body.outcome).toBe('no-read')
    expect(listOrdersOfPlan(temp.db, order.plan_card_id ?? '').map((one) => one.status)).toEqual(['REMOVED'])
    expect(requests()).toHaveLength(2)
  }, 10_000)

  it('the second half refused (a day gate red meanwhile): the plan is left with no live order, the rows say why', async () => {
    const order = await placed()
    const { status, body } = await press(order, { until: '15:00' }, () => {
      removed(order)()
      judged = judgedOf(facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] }), now.getTime())
    })
    expect(status).toBe(200)
    if (body.outcome !== 'second-refused') throw new Error(`not refused: ${body.outcome}`)
    expect(body.verdict.rows.filter((row) => !row.pass).map((row) => row.gate)).toContain('S6')
    expect(listOrdersOfPlan(temp.db, order.plan_card_id ?? '').map((one) => one.status)).toEqual(['REMOVED'])
    expect(requests()).toHaveLength(2)
  })

  it('the dialog’s read sets the order aside: S7 passes for a change, while an ordinary send is refused', async () => {
    const order = await placed()
    const change = await app().request(`/api/executor/orders/${order.id}/replace?until=15%3A00`)
    expect(change.status).toBe(200)
    const read = (await change.json()) as { verdict: { rows: { gate: string; pass: boolean }[]; sendable: boolean } }
    expect(read.verdict.rows.find((row) => row.gate === 'S7')?.pass).toBe(true)
    const ordinary = (await (await app().request(`/api/executor/plans/${order.plan_card_id ?? ''}/preflight`)).json()) as typeof read
    expect(ordinary.verdict.rows.find((row) => row.gate === 'S7')?.pass).toBe(false)
    // Nothing to change on an order that is not live, or being cancelled.
    answer(order.id, 2, { status: 'REMOVED', order: '385816903' })
    tick()
    expect((await app().request(`/api/executor/orders/${order.id}/replace?until=15%3A00`)).status).toBe(409)
  })
})

/**
 * **A change of a live order while the day is paused** (PAUSE-1, D-1121; plan §6.2 I7, I7b): refused at its first half, so
 * the order is never touched; and a pause pressed inside its wait never strands it — the second half is the same press.
 */
describe('PAUSE-1 — a change of a live order and a pause', () => {
  it('pressed while paused: refused at its first half (S6 «paused») — no cancel written, the order live as it was', async () => {
    const order = await placed()
    pauseFrom(temp.db, accountId, now, new Date(now.getTime() + 3_600_000))
    const response = await app().request(`/api/executor/orders/${order.id}/replace`, { method: 'POST', ...json({ until: '15:00' }) })
    expect(response.status).toBe(409)
    const body = (await response.json()) as { verdict: { rows: { gate: string; reason: { key: string } }[] } }
    expect(body.verdict.rows.find((row) => row.gate === 'S6')?.reason.key).toBe('paused')
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'PLACED', cancel_id: null })
    expect(requests()).toHaveLength(1)
  })

  it('a pause pressed inside its wait never strands the order: the second half is sent (the reviewer’s MAJOR 2 on the plan)', async () => {
    const order = await placed()
    const { status, body } = await press(order, { until: '15:00' }, () => {
      removed(order)()
      pauseFrom(temp.db, accountId, now, new Date(now.getTime() + 3_600_000))
    })
    expect(status).toBe(201)
    if (body.outcome !== 'sent') throw new Error(`not sent: ${body.outcome}`)
    expect(body.order).toMatchObject({ status: 'SENT', replaces: order.id })
  })

  it('no page can claim to be that second half: the send route refuses a body naming `replaces` (400), nothing written', async () => {
    const plan = createCard(temp.db, makeCard(accountId, PLAN), BY_OWNER)
    expect((await app().request(`/api/executor/plans/${plan.id}/send`, { method: 'POST', ...json({ replaces: 'k3f9x2ab' }) })).status).toBe(400)
    expect(requests()).toEqual([])
  })
})
