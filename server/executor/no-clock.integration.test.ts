import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { parseRequest } from '../../shared/executor/protocol-read.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { getExecutorOrder, insertExecutorOrder } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { withdrawPlan } from '../repository/plan-closures.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { NoBrokerClock } from './cancel.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { createExecutorPass, type ExecutorPass } from './pass.ts'
import { createExecutorTokenStore, type ExecutorTokenStore } from './token-store.ts'

/**
 * **A cancel that cannot be written for want of the broker's clock is said once per order, not on every tick** (GUARD-READ-1
 * item 0, D-1146; found in BATCH 5's gate: shard 2's server logged it every 5 s for `plan-executor.spec`'s «Duplicate on a
 * plan that ended», whose order sits on an account no clock was ever measured for). The treatment a missing token already
 * has: said once per order while that lasts, tried again every tick — written the first tick a clock is measured — and an
 * order not met so in a tick forgotten, so it is said again if it comes back. **Nothing else in the pass changes**: no
 * cancel is written without a clock, every other order's work in the tick still runs, any other failure is said as before.
 *
 * One pass for the whole case (the server keeps one, `mount.ts`), so its memory is what is tested. The EA is played by this
 * file in a temp folder, never his MetaTrader folder (rule 18). The live guard's fixture day, broker UTC+3, noon.
 * Red-proofs, this file alone: the memory never read (every tick said again); the memory never forgotten (a set that only
 * grows: a returning order never said again); a non-clock failure taken for a clock one (said once); an order said once
 * no longer tried; E-6's, and the retry's, failure reported plainly every tick.
 */
const TOKEN = 'h4mr4h-t0ken-0123456789'
const NOW = new Date((NOON - 180 * 60) * 1000) // noon on the broker's clock
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const
const [UNCLOCKED, CLOCKED] = [96_440, 96_441] as const
const utc = (ms: number): string => new Date(ms).toISOString()

let temp: TempDb
let folder: string
let files: ExecFiles
let now: Date
let token: ExecutorTokenStore
let reported: unknown[]
let judged: Map<string, JudgedDay>
let pass: ExecutorPass
let serial = 0

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-no-clock-'))
  files = createExecFiles({ folder, override: true })
  now = NOW
  reported = []
  judged = new Map()
  const store = createExecutorTokenStore(path.join(temp.dataRoot, 'secrets'))
  store.write(TOKEN)
  token = store
  pass = createExecutorPass({
    db: temp.db, files, token: { read: () => token.read(), write: (value) => { token.write(value) } }, judgedOf: (id) => judged.get(id) ?? null, now: () => now,
    randomBytes: () => { serial += 1; return Uint8Array.from([serial % 256, Math.floor(serial / 256), 9, 3, 4, 5, 6, 7]) },
    report: (cause) => reported.push(cause),
  })
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

/** An account on `login`; its clock measured only when asked. */
function account(login: number, clock: boolean): string {
  const id = createAccount(temp.db, makeAccount({ mt5_account_number: login, rr_min_hundredths: null })).id
  if (clock) measure(id, login)
  saveExecRules(temp.db, id, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  return id
}
const measure = (accountId: string, login: number): void => {
  recordOffset(temp.db, { account_id: accountId, login, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
}

/** A placed order on a plan of its own, sent ten minutes ago and live for fifty more — as the executor's pass leaves one. */
function placed(accountId: string, login: number, more: Partial<ExecutorOrder> = {}): { readonly order: string; readonly plan: string } {
  const plan = createCard(temp.db, makeCard(accountId, PLAN), BY_OWNER).id
  const id = randomUUID().replaceAll('-', '').slice(0, 8)
  insertExecutorOrder(temp.db, {
    id, account_id: accountId, plan_card_id: plan, login, status: 'PLACED', refusal: null, retcode: null, risk_minor: 5_000,
    expires_broker: '2026-10-12T12:50:00', order_ticket: 'ORDER:405771851', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null,
    doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED', ended_broker: null, ended_cause: null,
    expires_at: utc(NOW.getTime() + 50 * 60_000), replaces: null, last_ack_n: 1, created_at: utc(NOW.getTime() - 600_000), updated_at: utc(NOW.getTime() - 590_000),
    ...more,
  } satisfies ExecutorOrder)
  return { order: id, plan }
}
const withdraw = (plan: string): void => { withdrawPlan(temp.db, plan, { id: randomUUID(), at: INSTANT }, BY_OWNER) }
const row = (id: string): ExecutorOrder | null => getExecutorOrder(temp.db, id)
const cancels = (): string[] => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).filter((name) => parseRequest(fs.readFileSync(path.join(folder, name), 'utf8'))?.op !== 'PLACE')
const unclockedSaid = (): string[][] => reported.filter((cause) => cause instanceof NoBrokerClock).map((cause) => [...cause.orderIds])
const at = (ms: number): void => { now = new Date(NOW.getTime() + ms) }
const judgedOf = (accountId: string, guard: GuardFacts): JudgedDay => ({ accountId, facts: guard, evaluation: evaluate(guard, []), deals: [], dealsAtMs: now.getTime(), atMs: now.getTime() })

describe('a closed plan’s order on an account whose broker clock was never measured', () => {
  it('is said once, not on every tick — and nothing is written while the clock is unknown', () => {
    const plain = account(UNCLOCKED, false)
    const { order, plan } = placed(plain, UNCLOCKED)
    withdraw(plan)
    for (const ms of [0, 5_000, 10_000, 15_000]) {
      at(ms)
      pass.tick()
    }
    expect(unclockedSaid()).toEqual([[order]])
    expect(String(reported[0])).toContain(`the cancel of ${order} was not written`)
    expect(cancels()).toEqual([])
    expect(row(order)).toMatchObject({ status: 'PLACED', cancel_id: null, cancel_reason: null })
  })

  it('is written the first tick after a clock is measured, and not said again', () => {
    const plain = account(UNCLOCKED, false)
    const { order, plan } = placed(plain, UNCLOCKED)
    withdraw(plan)
    pass.tick()
    at(5_000)
    pass.tick()
    measure(plain, UNCLOCKED)
    at(10_000)
    pass.tick()
    expect(row(order)).toMatchObject({ cancel_reason: 'PLAN_CLOSED' })
    expect(cancels()).toHaveLength(1)
    expect(unclockedSaid()).toEqual([[order]])
  })

  it('each order is said once, a second one when it comes — and every other order’s work in the tick still runs', () => {
    const plain = account(UNCLOCKED, false)
    const other = account(CLOCKED, true)
    const first = placed(plain, UNCLOCKED)
    const second = placed(plain, UNCLOCKED)
    const theirs = placed(other, CLOCKED)
    withdraw(first.plan)
    withdraw(theirs.plan)
    pass.tick()
    expect(row(theirs.order), 'the clocked account’s cancel, in the same tick').toMatchObject({ cancel_reason: 'PLAN_CLOSED' })
    expect(unclockedSaid()).toEqual([[first.order]])
    at(5_000)
    withdraw(second.plan)
    pass.tick()
    at(10_000)
    pass.tick()
    expect(unclockedSaid()).toEqual([[first.order], [second.order]])
    expect(row(first.order)).toMatchObject({ cancel_id: null })
    expect(row(second.order)).toMatchObject({ cancel_id: null })
  })

  it('an order not met so in a tick is forgotten, and said again when it is met again', () => {
    const plain = account(UNCLOCKED, false)
    const { order, plan } = placed(plain, UNCLOCKED)
    withdraw(plan)
    pass.tick()
    // Past its window with no token, a closed plan's order is not tried at all (the token's own rule): not met, forgotten.
    const kept = token
    token = { read: () => null, write: () => undefined }
    at(2 * 3_600_000)
    pass.tick()
    token = kept
    at(2 * 3_600_000 + 5_000)
    pass.tick()
    at(2 * 3_600_000 + 10_000)
    pass.tick()
    expect(unclockedSaid()).toEqual([[order], [order]])
  })

  it('any other failure is said as before: no token inside the window, every tick', () => {
    const plain = account(UNCLOCKED, false)
    const { plan } = placed(plain, UNCLOCKED)
    withdraw(plan)
    token = { read: () => null, write: () => undefined }
    pass.tick()
    at(5_000)
    pass.tick()
    expect(unclockedSaid()).toEqual([])
    expect(reported.map(String)).toEqual(['Error: [executor] no token is set: the cancel was not written', 'Error: [executor] no token is set: the cancel was not written'])
  })
})

describe('E-6 on an account whose broker clock was never measured', () => {
  // A state the app cannot reach (data-integrity-reviewer's note 6): the guard judges no account whose clock is unknown
  // (`tick.ts` stops at `clock`), so no fresh judging names one. The pass is tested as it would meet it.
  it('a red day gate’s CANCEL_ALL is said once for its orders, and written once a clock is measured', () => {
    const plain = account(UNCLOCKED, false)
    const first = placed(plain, UNCLOCKED)
    const second = placed(plain, UNCLOCKED)
    const red = (): void => { judged.set(plain, judgedOf(plain, facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] }))) }
    for (const ms of [0, 5_000, 10_000]) {
      at(ms)
      red()
      pass.tick()
    }
    expect(unclockedSaid().map((ids) => [...ids].sort())).toEqual([[first.order, second.order].sort()])
    expect(cancels()).toEqual([])
    measure(plain, UNCLOCKED)
    at(15_000)
    red()
    pass.tick()
    expect(row(first.order)).toMatchObject({ cancel_reason: 'GATE_R29' })
    expect(row(second.order)).toMatchObject({ cancel_reason: 'GATE_R29' })
    expect(unclockedSaid()).toHaveLength(1)
  })
})

describe('the journal’s try again of a refused cancel, on an account whose broker clock was never measured', () => {
  // Not reachable in his journal (data-integrity-reviewer's minor 1): a refused cancel was written, so its clock was known,
  // and a measured clock is never deleted but with its account. Seeded as a row, so the retry's path is pinned too.
  it('is said once, not on every tick, and nothing is written', () => {
    const plain = account(UNCLOCKED, false)
    const { order, plan } = placed(plain, UNCLOCKED, {
      cancel_id: 'zzzzzzz1', cancel_reason: 'PLAN_CLOSED', cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031, cancel_at: utc(NOW.getTime() - 20_000),
    })
    withdraw(plan)
    for (const ms of [0, 5_000, 10_000]) {
      at(ms)
      pass.tick()
    }
    expect(unclockedSaid()).toEqual([[order]])
    expect(cancels()).toEqual([])
    expect(row(order)).toMatchObject({ cancel_id: 'zzzzzzz1', cancel_refusal: 'SEND_FAILED', cancel_try: null, part: null, part_of: null })
  })
})
