import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { parseRequest } from '../../shared/executor/protocol-read.ts'
import { formatHeartbeat } from '../../shared/executor/protocol.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount, getAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { listAllExecutorOrders } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { levelLinesOfCard } from '../repository/plan-chart.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { NO_READS, pendingFactsOf } from './press-reads.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **A two-target plan sent by one press: two rows, two files** (PLAN-PARTS-2, D-1238; the plan's §P3). The journal's side only, in
 * a temp folder that stands for MetaTrader's (rule 18); the live guard's fixture day, noon on the broker's clock.
 *
 * The plan: 0.05 lot from 4150.00, stop 4148.73, 0.03 at 4160.00 and 0.02 at 4180.00 — 5.01 + 3.34 = 8.35 at risk.
 *
 * Red-proofs, this file alone: the two inserts in two transactions; half 2 given the smaller id; half 2's file written though
 * half 1's failed; a half's risk of 0 read as unknown; the pair refused for its own other half.
 */
const LOGIN = 96_440
const NOW = new Date((NOON - 180 * 60) * 1000)
const PLAN = {
  kind: 'PLAN', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_873, target_price_scaled: 416_000, volume_lots_hundredths: 5,
  target2_price_scaled: 418_000, part1_lots_hundredths: 3, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30',
} as const

let temp: TempDb
let folder: string
let files: ExecFiles
let judged: JudgedDay
let accountId: string
let serial: number

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-send-parts-'))
  files = createExecFiles({ folder, override: true })
  serial = 30
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write('h4mr4h-t0ken-0123456789')
  judged = judgedOf(facts())
  const beat = path.join(folder, `heartbeat-${String(LOGIN)}.txt`)
  fs.writeFileSync(beat, formatHeartbeat({ login: LOGIN, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.01' }, '2026-10-12T12:00:00'))
  fs.utimesSync(beat, NOW, NOW)
})
afterEach(() => {
  vi.restoreAllMocks()
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

/** The account's newest gold opening paid 1.00 for 0.05 lot, or `commission` — what an exit reserves. */
function judgedOf(guard: GuardFacts, commission = -100): JudgedDay {
  return { accountId, facts: guard, evaluation: evaluate(guard, []), deals: [deal({ entry: 'IN', commission_minor: commission, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })], dealsAtMs: NOW.getTime(), atMs: NOW.getTime() }
}

/** Each id drawn is SMALLER than the one before, so the first drawn must not be half 1's. */
const app = (over: Partial<{ files: ExecFiles }> = {}) => new Hono().route('/api/executor', executorRoutes({
  db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged, now: () => NOW,
  randomBytes: () => { serial -= 1; return Uint8Array.from([serial, 1, 2, 3, 4, 5, 6, 7]) }, quotes: NO_QUOTES, terminal: flatTerminal(LOGIN), ...over,
}))
const plan = (more: Partial<Card> = {}): Card => createCard(temp.db, makeCard(accountId, { ...PLAN, ...more }), BY_OWNER)
const press = (id: string, over: Partial<{ files: ExecFiles }> = {}, body: object = {}) =>
  app(over).request(`/api/executor/plans/${id}/send`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const requests = (): string[] => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).sort()
const requestOf = (order: ExecutorOrder) => parseRequest(fs.readFileSync(path.join(folder, `req-${String(LOGIN)}-${order.id}.txt`), 'utf8'))
/** The ledger's two rows, half 1 then half 2. */
function halves(): readonly [ExecutorOrder, ExecutorOrder] {
  const rows = listAllExecutorOrders(temp.db)
  const [one, two] = [rows.find((row) => row.part === 1), rows.find((row) => row.part === 2)]
  if (rows.length !== 2 || one === undefined || two === undefined) throw new Error(`not a pair: ${JSON.stringify(rows.map((row) => row.part))}`)
  return [one, two]
}
type Row = { gate: string; pass: boolean; reason: { key: string; ticket?: string } }
const rowOf = async (planId: string, gate: string): Promise<Row | undefined> =>
  ((await (await app().request(`/api/executor/plans/${planId}/preflight`)).json()) as { verdict: { rows: Row[] } }).verdict.rows.find((row) => row.gate === gate)

describe('one confirm on a two-target plan', () => {
  it('writes two rows and two whole requests, alike in everything but the id, the target and the lots', async () => {
    const { id } = plan()
    const response = await press(id)
    expect(response.status).toBe(201)
    const [one, two] = halves()
    expect(await response.json(), 'the press is answered with half 1').toEqual(one)
    expect(one).toMatchObject({ plan_card_id: id, status: 'SENT', part: 1, part_of: null, risk_minor: 501 })
    expect(two).toMatchObject({ plan_card_id: id, status: 'SENT', part: 2, part_of: one.id, risk_minor: 334 })
    expect({ ...two, id: one.id, part: one.part, part_of: one.part_of, risk_minor: one.risk_minor }, 'one moment, one expiry, one login').toEqual(one)

    expect(requests()).toEqual([`req-${String(LOGIN)}-${one.id}.txt`, `req-${String(LOGIN)}-${two.id}.txt`])
    const [asked1, asked2] = [requestOf(one), requestOf(two)]
    expect(asked1).toMatchObject({ op: 'PLACE', id: one.id, plan: id, entry: '4150.00', sl: '4148.73', tp: '4160.00', lots: '0.03', created_broker: '2026-10-12T12:00:00', expires_broker: '2026-10-12T13:00:00' })
    expect(asked2).toMatchObject({ op: 'PLACE', id: two.id, tp: '4180.00', lots: '0.02' })
    expect({ ...asked2, id: one.id, tp: '4160.00', lots: '0.03' }).toEqual(asked1)
  })

  it('gives half 1 the smaller id: the EA takes two files of one second by their ids', async () => {
    await press(plan().id)
    const [one, two] = halves()
    expect(one.id < two.id, `${one.id} before ${two.id}`).toBe(true)
  })

  it('holds the plan’s own risk in the two rows, to the cent — and another plan’s press counts it once', async () => {
    const mine = plan()
    const read = (await (await app().request(`/api/executor/plans/${mine.id}/preflight`)).json()) as { preview: { risk_minor: number } }
    await press(mine.id)
    const [one, two] = halves()
    expect(one.risk_minor + two.risk_minor).toBe(read.preview.risk_minor)
    const account = getAccount(temp.db, accountId)
    if (account === null) throw new Error('no account')
    const { unanswered } = pendingFactsOf(temp.db, plan(), account, NOW, NO_READS)
    expect(unanswered.reduce((sum, order) => sum + order.risk_minor, 0)).toBe(835)
  })

  it('sends a half whose risk rounds to nothing: 0 is known, never «unknown» (found 8)', async () => {
    const guard = facts()
    const gold = guard.instruments.get('XAUUSD')
    if (gold === undefined) throw new Error('no gold in the fixture')
    judged = judgedOf(facts({ instruments: new Map([['XAUUSD', { ...gold, value_per_unit_minor: 10 }]]) }), 0)
    const { id } = plan({ part1_lots_hundredths: 4 })
    const read = (await (await app().request(`/api/executor/plans/${id}/preflight`)).json()) as { preview: { risk_minor: number; halves: { risk_minor: number | null }[] } }
    expect(read.preview.halves[1]?.risk_minor, 'the dialog says 0, not «—»').toBe(0)
    expect((await press(id)).status).toBe(201)
    const [one, two] = halves()
    expect([one.risk_minor, two.risk_minor]).toEqual([read.preview.risk_minor, 0])
    expect(requests()).toHaveLength(2)
  })

  it('writes the plan’s two level lines with the rows, once', async () => {
    const { id } = plan({ invalidation_kind: null })
    await press(id, {}, { chart_lines: { cancel: true, invalidation: false } })
    expect(levelLinesOfCard(temp.db, id)).toEqual({ cancel: true, invalidation: false })
    expect(getCard(temp.db, id)?.updated_at, 'the send is no edit of the card').toBe(getCard(temp.db, id)?.created_at)
  })

  it('a second press while the pair waits is S7 ✖, and writes nothing more', async () => {
    const { id } = plan()
    await press(id)
    expect((await press(id)).status).toBe(409)
    expect(await rowOf(id, 'S7')).toMatchObject({ pass: false, reason: { key: 'plan-waiting' } })
    expect([listAllExecutorOrders(temp.db).length, requests().length]).toEqual([2, 2])
  })
})

describe('S10, one leg at a time', () => {
  it('passes for the plan whose own halves wait, and refuses another plan on the same side', async () => {
    const mine = plan()
    const other = plan({ target2_price_scaled: null, part1_lots_hundredths: null })
    await press(mine.id)
    expect(await rowOf(mine.id, 'S10')).toMatchObject({ pass: true, reason: { key: 'stack-ok' } })
    expect(await rowOf(other.id, 'S10')).toMatchObject({ pass: false, reason: { key: 'order-live' } })
    expect((await press(other.id)).status).toBe(409)
    expect(requests()).toHaveLength(2)
  })
})

describe('a pair that cannot be written whole', () => {
  it('a second row the table refuses takes the first with it — no row, no file', async () => {
    temp.db.exec(`CREATE TEMP TRIGGER no_second_half BEFORE INSERT ON main.executor_orders WHEN NEW.part = 2 BEGIN SELECT RAISE(ABORT, 'no second half'); END`)
    expect((await press(plan().id)).status).toBe(500)
    expect(listAllExecutorOrders(temp.db)).toEqual([])
    expect(requests()).toEqual([])
  })

  it('half 1’s file fails: both rows end UNSENT, no second file is tried, and the plan may be sent again', async () => {
    const { id } = plan()
    const tried: string[] = []
    const failing: ExecFiles = { ...files, writeRequest: (name) => { tried.push(name); throw new Error('disk full') } }
    expect((await press(id, { files: failing })).status).toBe(500)
    expect(halves().map((row) => row.status)).toEqual(['UNSENT', 'UNSENT'])
    expect(tried).toHaveLength(1)
    expect(requests()).toEqual([])
    expect(await rowOf(id, 'S7')).toMatchObject({ pass: true, reason: { key: 'resend' } })
  })

  it('half 2’s file fails: half 2 alone is UNSENT, half 1 stands uncancelled, and S7 holds the whole plan', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { id } = plan()
    const failing: ExecFiles = { ...files, writeRequest: (name, text) => { if (requests().length === 1) throw new Error('disk full'); files.writeRequest(name, text) } }
    const response = await press(id, { files: failing })
    expect(response.status, 'sent in part, not failed: half 1 is on its way').toBe(201)
    const [one, two] = halves()
    expect([one.status, two.status, one.cancel_id]).toEqual(['SENT', 'UNSENT', null])
    expect(requests()).toEqual([`req-${String(LOGIN)}-${one.id}.txt`])
    expect(said).toHaveBeenCalledTimes(1)
    expect(await rowOf(id, 'S7')).toMatchObject({ pass: false, reason: { key: 'plan-waiting' } })
  })
})
