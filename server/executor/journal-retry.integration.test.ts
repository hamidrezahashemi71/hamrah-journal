import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CANCEL_TRIES } from '../../shared/executor/cancel-retry.ts'
import { redDayGate } from '../../shared/executor/day-gates.ts'
import { formatAck, formatHeartbeat, type Ack, type CancelRefusalCode } from '../../shared/executor/protocol.ts'
import { parseRequest } from '../../shared/executor/protocol-read.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { journalTakeHolds, takeForJournal, type JournalTake } from '../repository/executor-cancels.ts'
import { countLiveOrders, getExecutorOrder } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { pauseFrom } from '../test-support/day-pause.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { retryJournalCancel } from './cancel.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { createExecutorPass } from './pass.ts'
import type { CancelNoticeDoor } from './refused-notice.ts'
import type { ExecutorDeps } from './service.ts'
import { createExecutorTokenStore, EXECUTOR_TOKEN_FILE } from './token-store.ts'

/**
 * **The journal tries its own refused cancel again — four tries in about 1¾ minutes, the window only when the last fails**
 * (EXEC-CANCEL-2, D-1100; the plan's §7.2, J1–J18). The EA is played by this file in a temp folder, never his MetaTrader
 * folder (rule 18); the door is a recording stand-in (no window is drawn in a test journal). The live guard's fixture day,
 * broker UTC+3; the orders placed at noon. Each `tick()` is a new pass — a restart between any two ticks — so nothing a pass
 * could keep in memory carries the count (J15 says so on purpose).
 *
 * Red-proofed against this file alone: the retry loop taken out (J1); `CANCEL_TRIES` read as ∞, and a window per written
 * refusal (J2); the spacing a millisecond early in the rule and the WHERE together (J3 — either alone holds it: the
 * rule's is pinned by `cancel-retry.test.ts`, the WHERE's by J14, the SQL without `+ @afterMs`); a try on an
 * unanswered cancel (J6: the rule's `open` and the WHERE's refusal clause both taken out — either alone holds it);
 * `cancel_try = NULL` dropped from `replaceSpentCancel`, and `cancel_reason <> 'OWNER'` dropped from the WHERE (J7,
 * mandatory); the WHERE without `cancel_id = @spentId` (J14, mandatory) and without its ceiling (J14); the count read as 1
 * whatever the row holds (J15); the reason not judged again (J16), and R9 judged on the one order's risk (J16, E-6's set);
 * `ownOrdersOf` reading a retrying cancel as none (J17); one window per refusal, not per moment (J13); no token read as a
 * set one, and tries without a token (the token cases). Not red-proofable here: the late refusal of a spent try (J9) — the ledger forgets the spent id, so no code can read it —
 * and the millisecond fragment's `ROUND`, exact on SQLite 3.53.4 for every millisecond tried.
 */
const LOGIN = 96_440
const TOKEN = 'h4mr4h-t0ken-0123456789'
const NOW = new Date((NOON - 180 * 60) * 1000) // noon on the broker's clock
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const
const greedy = (): GuardFacts => facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] })
/** The day's budget at 0.5 %: R9's room below a large order's risk, not a small one's. */
const budgeted = (): GuardFacts => facts({ settings: { budget_bp: 50 } })

let temp: TempDb
let folder: string
let files: ExecFiles
let now: Date
let judged: JudgedDay | null
let red: boolean
let tight: boolean
let accountId: string
let reported: unknown[]
let said: Parameters<CancelNoticeDoor['say']>[0][]
let failing: boolean

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-journal-retry-'))
  files = createExecFiles({ folder, override: true })
  now = NOW
  red = false
  tight = false
  reported = []
  said = []
  failing = false
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write(TOKEN)
  judged = judgedOf(facts())
  fs.writeFileSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), formatHeartbeat({ login: LOGIN, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.01' }, '2026-10-12T12:00:00'))
  const beat = new Date(NOW.getTime() - 5_000)
  fs.utimesSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), beat, beat)
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

function judgedOf(guard: GuardFacts, atMs = now.getTime()): JudgedDay {
  const opening = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })
  return { accountId, facts: guard, evaluation: evaluate(guard, []), deals: [opening], dealsAtMs: atMs, atMs }
}

const door: CancelNoticeDoor = {
  say: (request) => {
    if (failing) throw new Error('the window could not be started')
    said.push(request)
  },
  language: () => 'fa',
}
let serial = 0
// The guard judges every tick: `red` is the mood gate closed, `tight` the day's budget at 0.5 % — each read fresh at the
// tick's moment (E-6's rule: a judging older than three ticks reads nothing as red).
const deps = (): ExecutorDeps => ({
  db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged ?? judgedOf(red ? greedy() : tight ? budgeted() : facts()), now: () => now,
  randomBytes: () => { serial += 1; return Uint8Array.from([serial % 256, Math.floor(serial / 256), 7, 3, 4, 5, 6, 7]) }, notice: door,
})
const app = () => new Hono().route('/api/executor', executorRoutes({ ...deps(), quotes: NO_QUOTES, terminal: flatTerminal(LOGIN) }))
const tick = (): void => { createExecutorPass({ ...deps(), report: (cause) => reported.push(cause) }).tick() }
const at = (ms: number): void => { now = new Date(NOW.getTime() + ms) }
const requests = (): string[] => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).sort()
const request = (name: string) => parseRequest(fs.readFileSync(path.join(folder, name), 'utf8'))
const cancels = (): string[] => requests().filter((name) => request(name)?.op !== 'PLACE')
const targetOf = (name: string): string | null => { const one = request(name); return one?.op === 'CANCEL' ? one.target : null }
const blank = { order: null, position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null } as const
const answer = (id: string, n: number, ack: Partial<Ack> & Pick<Ack, 'status'>): void => {
  fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${id}-${String(n)}.txt`), formatAck({ ...blank, id, at_broker: '2026-10-12T12:00:05', ...ack }))
}
const row = (id: string): ExecutorOrder => {
  const found = getExecutorOrder(temp.db, id)
  if (found === null) throw new Error(`no order ${id}`)
  return found
}
const press = async (id: string): Promise<number> => (await app().request(`/api/executor/orders/${id}/cancel`, { method: 'POST' })).status
const s7 = async (planId: string): Promise<string | undefined> => {
  const read = (await (await app().request(`/api/executor/plans/${planId}/preflight`)).json()) as { verdict: { rows: { gate: string; reason: { key: string } }[] } }
  return read.verdict.rows.find((one) => one.gate === 'S7')?.reason.key
}

/** A plan sent and answered PLACED at noon, its order ticket its own. */
async function placed(more: Partial<Card> = {}, ticket = '405048097'): Promise<ExecutorOrder> {
  const plan = createCard(temp.db, makeCard(accountId, { ...PLAN, ...more }), BY_OWNER)
  const response = await app().request(`/api/executor/plans/${plan.id}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  if (response.status !== 201) throw new Error(`the send was refused (${String(response.status)}): ${await response.text()}`)
  const order = (await response.json()) as ExecutorOrder
  answer(order.id, 1, { status: 'PLACED', order: ticket, type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
  tick()
  return row(order.id)
}
const close = (order: ExecutorOrder): void => { temp.db.prepare('UPDATE cards SET missed_at = ? WHERE id = ?').run(now.toISOString(), order.plan_card_id) }
const reopen = (order: ExecutorOrder): void => { temp.db.prepare('UPDATE cards SET missed_at = NULL WHERE id = ?').run(order.plan_card_id) }
/** MetaTrader refuses the row's cancel now — 10031 by default, no connection to the broker (2026-11-23). */
const refuse = (order: ExecutorOrder, code: CancelRefusalCode = 'SEND_FAILED', retcode: number | null = 10_031): void => {
  answer(row(order.id).cancel_id ?? '', 1, { status: 'REFUSED', reason: code, code: retcode })
}

/** A closed plan's cancel, written at noon and refused at once (10031): try 1 of 4. */
async function refusedOnce(more: Partial<Card> = {}, ticket = '405048097'): Promise<ExecutorOrder> {
  const order = await placed(more, ticket)
  close(order)
  tick()
  expect(row(order.id)).toMatchObject({ cancel_reason: 'PLAN_CLOSED', cancel_try: null, part: null, part_of: null })
  refuse(order)
  tick()
  return row(order.id)
}

/** Every try of the chain refused at the moment it comes due: +15, +45, +105 s from noon. */
function refuseUntil(order: ExecutorOrder, last: number): void {
  const due = [0, 15_000, 45_000, 105_000]
  for (let n = 2; n <= last; n += 1) {
    at(due[n - 1] ?? 0)
    tick()
    expect(row(order.id).cancel_try).toBe(n)
    refuse(order)
    tick()
  }
}

/** The take that follows a refused cancel of the journal's, judged at its due moment (`afterMs` 15 s: a first cancel's). */
const takeAfter = (spent: ExecutorOrder): JournalTake => ({
  orderId: spent.id, spentId: spent.cancel_id ?? '', spentReason: spent.cancel_reason ?? 'PLAN_CLOSED', spentTry: spent.cancel_try,
  afterMs: 15_000, atMs: Date.parse(spent.cancel_at ?? '') + 15_000, tryNo: (spent.cancel_try ?? 1) + 1, reason: 'PLAN_CLOSED',
})
const swap = (take: JournalTake, newId = 'zzzzzzz1'): boolean => takeForJournal(temp.db, { ...take, newId, at: new Date(take.atMs).toISOString() })

const GAVE_UP = (name: string): string => `ژورنال ${String(CANCEL_TRIES)} بار تلاش کرد و متاتریدر لغو سفارش ${name} را نپذیرفت: متاتریدر به سرور بروکر وصل نبود (کد 10031) — سفارش هنوز در متاتریدر است.`

describe('J1 — a closed plan’s cancel refused 10031 is tried again at +15 s', () => {
  it('no window; no file before +15 s; at it one new CANCEL naming the order — the row its new id, try 2, the refusal cleared', async () => {
    const order = await refusedOnce()
    const first = order.cancel_id ?? ''
    expect(order).toMatchObject({ cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031, cancel_try: null, part: null, part_of: null })
    expect(said).toEqual([])
    at(15_000 - 1)
    tick()
    expect(cancels()).toHaveLength(1)
    at(15_000)
    tick()
    const tried = row(order.id)
    expect(tried).toMatchObject({ status: 'PLACED', cancel_reason: 'PLAN_CLOSED', cancel_at: now.toISOString(), cancel_refusal: null, cancel_retcode: null, cancel_try: 2 })
    expect(tried.cancel_id).not.toBe(first)
    expect(cancels()).toHaveLength(2)
    expect(request(`req-${String(LOGIN)}-${tried.cancel_id ?? ''}.txt`)).toMatchObject({ op: 'CANCEL', target: order.id, reason: 'PLAN_CLOSED', created_broker: '2026-10-12T12:00:15' })
    expect(said).toEqual([])
    expect(reported).toEqual([])
  })
})

describe('J2 — the budget: four tries, one window at the fourth refusal', () => {
  it('exactly four cancel files; the window once, with the tries; further ticks write and say nothing', async () => {
    const order = await refusedOnce()
    refuseUntil(order, 3)
    expect(said).toEqual([])
    at(105_000)
    tick()
    expect(row(order.id).cancel_try).toBe(4)
    refuse(order)
    tick()
    expect(cancels()).toHaveLength(4)
    expect(said).toEqual([{ lines: [GAVE_UP('XAUUSD خرید 0.05')], quiet: '12:00 بروکر', mark: 'danger', stay: 'until-closed' }])
    for (const ms of [120_000, 300_000, 3_600_000]) {
      at(ms)
      tick()
    }
    expect(cancels()).toHaveLength(4)
    expect(said).toHaveLength(1)
    expect(row(order.id)).toMatchObject({ status: 'PLACED', cancel_try: 4, cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031 })
  })
})

describe('J3 — the spacing, to the millisecond', () => {
  it('try 2 at +15 s, try 3 at try 2’s +30 s, try 4 at try 3’s +60 s — never a millisecond early; an open try writes nothing', async () => {
    at(441) // a moment with milliseconds, as his was
    const order = await refusedOnce()
    for (const [tryNo, written] of [[2, 441 + 15_000], [3, 441 + 45_000], [4, 441 + 105_000]] as const) {
      at(written - 1)
      tick()
      expect(row(order.id).cancel_try).toBe(tryNo === 2 ? null : tryNo - 1)
      at(written)
      tick()
      expect(row(order.id)).toMatchObject({ cancel_try: tryNo, cancel_at: now.toISOString() })
      tick() // a second tick over the open try
      expect(cancels()).toHaveLength(tryNo)
      refuse(order)
      tick()
    }
  })
})

describe('J4 — a final code: no try, the window at once with today’s sentence', () => {
  it.each([
    ['DISABLED', null, 'اجراکننده خاموش است'],
    ['SEND_FAILED', 10_027, 'الگو تریدینگ در متاتریدر خاموش است (Ctrl+E) (کد 10027)'],
  ] as const)('a closed plan’s refused %s %s', async (code, retcode, why) => {
    const order = await placed()
    close(order)
    tick()
    refuse(order, code, retcode)
    tick()
    expect(said.map((one) => one.lines[0])).toEqual([`متاتریدر لغو سفارش XAUUSD خرید 0.05 را نپذیرفت: ${why} — سفارش هنوز در متاتریدر است.`])
    at(3_600_000)
    tick()
    expect(cancels()).toHaveLength(1)
    expect(said).toHaveLength(1)
  })

  it('E-6’s refused 10027: the window at once, no try', async () => {
    const order = await placed()
    judged = null
    red = true
    tick()
    expect(row(order.id).cancel_reason).toBe('GATE_R29')
    refuse(order, 'SEND_FAILED', 10_027)
    tick()
    expect(said).toHaveLength(1)
    at(60_000)
    tick()
    expect(cancels()).toHaveLength(1)
  })
})

describe('J5 — STALE: MetaTrader back after an hour', () => {
  it('nothing on the silence; the EA’s late answer is the signal — the next try in the same tick, counted', async () => {
    const order = await placed()
    close(order)
    tick()
    at(3_600_000)
    tick()
    expect(cancels()).toHaveLength(1)
    refuse(order, 'STALE', null)
    tick()
    expect(row(order.id)).toMatchObject({ cancel_try: 2, cancel_refusal: null, cancel_at: now.toISOString() })
    expect(cancels()).toHaveLength(2)
    expect(said).toEqual([])
  })
})

describe('J6 — silence: no answer for ten minutes', () => {
  it('no file, ever, on silence; no window', async () => {
    const order = await placed()
    close(order)
    tick()
    for (let ms = 5_000; ms <= 600_000; ms += 5_000) {
      at(ms)
      tick()
    }
    expect(cancels()).toHaveLength(1)
    expect(row(order.id)).toMatchObject({ cancel_try: null, part: null, part_of: null, cancel_refusal: null })
    expect(said).toEqual([])
  })
})

describe('J7 — his press on a refused journal try (mandatory red-proof)', () => {
  it('201: his OWNER cancel takes the row, its try cleared; the journal never tries his', async () => {
    const order = await refusedOnce()
    refuseUntil(order, 2)
    expect(row(order.id)).toMatchObject({ cancel_try: 2, cancel_refusal: 'SEND_FAILED' })
    expect(await press(order.id)).toBe(201)
    expect(row(order.id)).toMatchObject({ cancel_reason: 'OWNER', cancel_try: null, part: null, part_of: null, cancel_refusal: null, cancel_at: now.toISOString() })
    refuse(order)
    tick()
    expect(said).toHaveLength(1) // his own refusal: said at once, as EXEC-CANCEL-1 says it
    at(600_000)
    tick()
    expect(cancels()).toHaveLength(3)
    expect(row(order.id).cancel_reason).toBe('OWNER')
  })

  it('the swap never takes his cancel, whatever reason is bound', async () => {
    const order = await placed()
    expect(await press(order.id)).toBe(201)
    refuse(order)
    tick()
    const his = row(order.id)
    expect(his).toMatchObject({ cancel_reason: 'OWNER', cancel_refusal: 'SEND_FAILED' })
    const take = { ...takeAfter(his), spentReason: 'OWNER' as const, atMs: NOW.getTime() + 60_000 }
    expect(journalTakeHolds(temp.db, take)).toBe(false)
    expect(swap(take)).toBe(false)
    expect(row(order.id)).toEqual(his)
  })
})

describe('J8 — one open cancel per order, through the tries', () => {
  it('try, then press: the open try refuses his press (409), nothing written', async () => {
    const order = await refusedOnce()
    at(15_000)
    tick()
    const open = row(order.id)
    expect(open.cancel_try).toBe(2)
    expect(await press(order.id)).toBe(409)
    expect(row(order.id)).toEqual(open)
    expect(cancels()).toHaveLength(2)
  })

  it('press, then tick: his cancel holds the row; the tick writes no try', async () => {
    const order = await refusedOnce()
    at(3_000)
    expect(await press(order.id)).toBe(201)
    at(15_000)
    tick()
    expect(row(order.id)).toMatchObject({ cancel_reason: 'OWNER', cancel_try: null, part: null, part_of: null })
    expect(cancels()).toHaveLength(2)
  })
})

describe('J9 — a late refusal of a spent try', () => {
  it('after the next swapped in, it is never read: the open try stays open, no window', async () => {
    const order = await refusedOnce()
    const first = order.cancel_id ?? ''
    at(15_000)
    tick()
    fs.rmSync(path.join(folder, `ack-${String(LOGIN)}-${first}-1.txt`))
    answer(first, 1, { status: 'REFUSED', reason: 'STALE' })
    tick()
    expect(row(order.id)).toMatchObject({ cancel_try: 2, cancel_refusal: null })
    expect(said).toEqual([])
  })
})

describe('J10 — a late REMOVED of the order, from an earlier try', () => {
  it('removed; the row keeps the newest try’s id; that try’s own answer is never read; no window', async () => {
    const order = await refusedOnce()
    at(15_000)
    tick()
    const second = row(order.id).cancel_id ?? ''
    answer(order.id, 2, { status: 'REMOVED', order: '405048097' })
    tick()
    expect(row(order.id)).toMatchObject({ status: 'REMOVED', cancel_id: second, cancel_try: 2 })
    answer(second, 1, { status: 'REMOVED' })
    at(120_000)
    tick()
    expect(row(order.id)).toMatchObject({ status: 'REMOVED', last_ack_n: 2 })
    expect(cancels()).toHaveLength(2)
    expect(said).toEqual([])
  })
})

describe('J11 — a fill between tries', () => {
  it('FILLED, S7 «plan-filled»; no further try, no window', async () => {
    const order = await refusedOnce()
    answer(order.id, 2, { status: 'FILLED', order: '405048097', position: '405048097' })
    tick()
    at(15_000)
    tick()
    expect(row(order.id).status).toBe('FILLED')
    expect(await s7(order.plan_card_id ?? '')).toBe('plan-filled')
    expect(cancels()).toHaveLength(1)
    expect(said).toEqual([])
  })
})

describe('J12 — the order’s own end, and an order past its life window', () => {
  it('EXPIRED between tries: no try, no window', async () => {
    const order = await refusedOnce()
    answer(order.id, 2, { status: 'EXPIRED', order: '405048097' })
    tick()
    at(15_000)
    tick()
    expect(row(order.id).status).toBe('EXPIRED')
    expect(cancels()).toHaveLength(1)
    expect(said).toEqual([])
  })

  it('a PLACED order past its window with no end is still tried — and gives up with its window (MAJOR 1)', async () => {
    const order = await placed()
    at(3 * 3_600_000)
    close(order)
    tick()
    refuse(order)
    tick()
    for (const ms of [15_000, 45_000, 105_000]) {
      at(3 * 3_600_000 + ms)
      tick()
      refuse(order)
      tick()
    }
    expect(cancels()).toHaveLength(4)
    expect(said.map((one) => one.lines[0])).toEqual([GAVE_UP('XAUUSD خرید 0.05')])
  })
})

describe('J13 — a CANCEL_ALL refused, its orders tried apart', () => {
  it('one removed in the tick, one placed: the placed one tried on its own CANCEL; the window names only it', async () => {
    const left = await placed({}, '405048097')
    const gone = await placed({}, '405048098')
    judged = null
    red = true
    tick()
    const all = row(left.id).cancel_id ?? ''
    expect(row(gone.id).cancel_id).toBe(all)
    answer(gone.id, 2, { status: 'REMOVED', order: '405048098' })
    answer(all, 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
    tick()
    expect(said).toEqual([])
    at(15_000)
    tick()
    const tried = row(left.id)
    expect(tried).toMatchObject({ cancel_try: 2, cancel_reason: 'GATE_R29' })
    expect(request(`req-${String(LOGIN)}-${tried.cancel_id ?? ''}.txt`)).toMatchObject({ op: 'CANCEL', target: left.id, reason: 'GATE_R29' })
    expect(row(gone.id)).toMatchObject({ status: 'REMOVED', cancel_id: all, cancel_try: null, part: null, part_of: null })
    refuseUntil(left, 4)
    expect(said.map((one) => one.lines[0])).toEqual([GAVE_UP('XAUUSD خرید 0.05')])
  })

  it('two placed: each row’s count its own; both giving up in one tick raise ONE window naming both', async () => {
    const one = await placed({}, '405048097')
    at(1)
    const two = await placed({ volume_lots_hundredths: 3 }, '405048098')
    at(0)
    judged = null
    red = true
    tick()
    answer(row(one.id).cancel_id ?? '', 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
    tick()
    for (const ms of [15_000, 45_000, 105_000]) {
      at(ms)
      tick()
      expect(row(one.id).cancel_try).toBe(row(two.id).cancel_try)
      expect(row(one.id).cancel_id).not.toBe(row(two.id).cancel_id)
      refuse(one)
      refuse(two)
      tick()
    }
    expect(cancels()).toHaveLength(1 + 3 * 2)
    expect(said).toEqual([{ lines: [GAVE_UP('XAUUSD خرید 0.05، XAUUSD خرید 0.03')], quiet: '12:00 بروکر', mark: 'danger', stay: 'until-closed' }])
  })
})

describe('J14 — the swap onto exactly the spent try (mandatory red-proof)', () => {
  it('a moment early, another id, reason or try, a bad next try, his reason: false — and the row untouched', async () => {
    at(441) // a moment with milliseconds, as his was: the wait is judged to the millisecond it holds
    const spent = await refusedOnce()
    const take = takeAfter(spent)
    expect(journalTakeHolds(temp.db, { ...take, atMs: take.atMs - 1 })).toBe(false)
    expect(swap({ ...take, spentId: 'zzzzzzz0' })).toBe(false)
    expect(swap({ ...take, spentReason: 'GATE_R29' })).toBe(false)
    expect(swap({ ...take, spentTry: 2 })).toBe(false)
    expect(swap({ ...take, tryNo: 3 })).toBe(false)
    expect(swap({ ...take, tryNo: 5 })).toBe(false)
    expect(swap({ ...take, reason: 'OWNER' })).toBe(false)
    expect(row(spent.id)).toEqual(spent)
    expect(journalTakeHolds(temp.db, take)).toBe(true)
  })

  it('takes it at its moment: the new id, the reason that holds now, the refusal cleared, its number kept — and never twice', async () => {
    const spent = await refusedOnce()
    const take = { ...takeAfter(spent), reason: 'GATE_R9' as const }
    expect(swap(take)).toBe(true)
    expect(row(spent.id)).toMatchObject({ cancel_id: 'zzzzzzz1', cancel_reason: 'GATE_R9', cancel_at: new Date(take.atMs).toISOString(), cancel_refusal: null, cancel_retcode: null, cancel_try: 2 })
    expect(swap(take, 'zzzzzzz2')).toBe(false) // the second tick over the same spent try: an open cancel now
    expect(journalTakeHolds(temp.db, { ...take, spentId: 'zzzzzzz1', spentReason: 'GATE_R9', spentTry: 2, tryNo: 3, afterMs: 30_000, atMs: take.atMs + 30_000 })).toBe(false) // open: never on silence
  })

  it('never past 0085’s ceiling: a fifth try is refused by the read, never thrown by the table after its file (the reviewer’s minor 1 on commit A)', async () => {
    const spent = await refusedOnce()
    temp.db.prepare('UPDATE executor_orders SET cancel_try = 4 WHERE id = ?').run(spent.id) // its last try, refused
    const last = row(spent.id)
    const take = { ...takeAfter(last), spentTry: 4, tryNo: 5, afterMs: 60_000, atMs: Date.parse(last.cancel_at ?? '') + 60_000 }
    expect(journalTakeHolds(temp.db, take)).toBe(false)
    expect(swap(take)).toBe(false)
    expect(row(spent.id)).toEqual(last)
  })

  it('never onto an order that ended', async () => {
    const spent = await refusedOnce()
    answer(spent.id, 2, { status: 'EXPIRED', order: '405048097' })
    tick()
    expect(swap(takeAfter(spent))).toBe(false)
  })

  it('an order read before the row moved: the read refuses, and no file is written', async () => {
    const spent = await refusedOnce()
    at(15_000)
    tick() // the pass's try takes the row
    expect(retryJournalCancel(deps(), spent, { tryNo: 2, afterMs: 15_000 }, 'PLAN_CLOSED')).toBe(false)
    expect(cancels()).toHaveLength(2)
    expect(reported).toEqual([])
  })
})

describe('J15 — a restart between tries', () => {
  it('the count and the spacing are the row’s: a new pass at try 2 refused writes try 3 at its +30 s; the window only at try 4', async () => {
    const order = await refusedOnce()
    const first = createExecutorPass({ ...deps(), report: (cause) => reported.push(cause) })
    at(15_000)
    first.tick()
    refuse(order)
    first.tick()
    const restarted = createExecutorPass({ ...deps(), report: (cause) => reported.push(cause) })
    at(45_000 - 1)
    restarted.tick()
    expect(row(order.id).cancel_try).toBe(2)
    at(45_000)
    restarted.tick()
    expect(row(order.id).cancel_try).toBe(3)
    refuse(order)
    restarted.tick()
    expect(said).toEqual([])
    at(105_000)
    tick()
    refuse(order)
    tick()
    expect(said).toHaveLength(1)
    expect(cancels()).toHaveLength(4)
  })
})

describe('J16 — the reason judged again before each try (Q2 = A)', () => {
  it('a closed plan restored: no try, no window; closed again: the next try at once, counted — with the reason that holds then', async () => {
    const order = await refusedOnce()
    reopen(order)
    at(60_000)
    tick()
    expect(cancels()).toHaveLength(1)
    expect(said).toEqual([])
    close(order)
    at(61_000)
    tick()
    expect(row(order.id)).toMatchObject({ cancel_try: 2, cancel_reason: 'PLAN_CLOSED' })
    refuse(order)
    tick()
    reopen(order)
    judged = null
    red = true // the plan open again, the day red: the try carries the day's reason
    at(91_000)
    tick()
    expect(row(order.id)).toMatchObject({ cancel_try: 3, cancel_reason: 'GATE_R29' })
  })

  it('a red gate’s try refused, the day no longer red — or its judging stale: no try; red again: resumed', async () => {
    const order = await placed()
    judged = null
    red = true
    tick()
    refuse(order)
    tick()
    red = false
    at(20_000)
    tick()
    expect(cancels()).toHaveLength(1)
    judged = judgedOf(greedy(), NOW.getTime()) // red, but judged 40 s ago: an unread day is not a red one
    at(40_000)
    tick()
    expect(cancels()).toHaveLength(1)
    judged = null
    red = true
    at(45_000)
    tick()
    expect(row(order.id)).toMatchObject({ cancel_try: 2, cancel_reason: 'GATE_R29' })
    expect(said).toEqual([])
  })
})

describe('J16 — R9 judged again as E-6 judges it: the room against the account’s live orders together (commit B reviewer’s minor 2)', () => {
  it('a CANCEL_ALL for R9: the order that fits alone is tried while its sibling keeps the day over budget — and not once that one is gone', async () => {
    const small = await placed({ volume_lots_hundredths: 1 }, '405048097')
    at(1)
    const large = await placed({ volume_lots_hundredths: 9 }, '405048098')
    at(0)
    // The precondition, judged here so the case cannot pass on numbers that do not mean it: the small one alone fits.
    const day = judgedOf(budgeted())
    expect(redDayGate(day, false, [small.risk_minor])).toBeNull()
    expect(redDayGate(day, false, [small.risk_minor, large.risk_minor])).toBe('GATE_R9')
    judged = null
    tight = true
    tick()
    expect(row(small.id).cancel_reason).toBe('GATE_R9')
    answer(row(small.id).cancel_id ?? '', 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
    tick()
    at(15_000)
    tick()
    expect(row(small.id)).toMatchObject({ cancel_try: 2, cancel_reason: 'GATE_R9' })
    expect(row(large.id)).toMatchObject({ cancel_try: 2, cancel_reason: 'GATE_R9' })
    answer(large.id, 2, { status: 'REMOVED', order: '405048098' }) // the large one goes
    refuse(small)
    tick()
    at(45_000)
    tick()
    expect(row(small.id)).toMatchObject({ cancel_try: 2, cancel_refusal: 'SEND_FAILED' }) // alone it fits: no reason, no try
    expect(said).toEqual([])
  })
})

describe('J17 — what the retries never change', () => {
  it('through every try: S7 «plan-cancelling», the live count 1, «تغییر شرط‌های لغو» refused', async () => {
    const order = await refusedOnce()
    const planId = order.plan_card_id ?? ''
    const holds = async (): Promise<void> => {
      expect(await s7(planId)).toBe('plan-cancelling')
      expect(countLiveOrders(temp.db, accountId, now.toISOString())).toBe(1)
      expect((await app().request(`/api/executor/orders/${order.id}/replace?until=15%3A00`)).status).toBe(409)
    }
    await holds() // try 1 refused
    at(15_000)
    tick()
    await holds() // try 2 open
    refuse(order)
    tick()
    await holds() // try 2 refused
  })
})

describe('J18 — a door that throws at the last refusal of a retried chain', () => {
  it('reported; the refusal kept; no fifth file; another order’s try in the same tick still written', async () => {
    const order = await refusedOnce({}, '405048097')
    const other = await placed({ volume_lots_hundredths: 3 }, '405048098')
    refuseUntil(order, 3)
    at(105_000)
    tick()
    close(other)
    tick()
    refuse(order)
    refuse(other)
    failing = true
    at(120_000)
    tick()
    expect(reported).toHaveLength(1)
    expect(row(order.id)).toMatchObject({ cancel_try: 4, cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031 })
    expect(row(other.id)).toMatchObject({ cancel_try: 2, cancel_refusal: null })
    failing = false
    at(600_000)
    tick()
    expect(cancels().filter((name) => targetOf(name) === order.id)).toHaveLength(4)
    expect(said).toEqual([])
  })
})

describe('the token gone between a refused cancel and its try (the plan’s §2.5)', () => {
  it('no try can be written: the refusal is said at its read, today’s sentence; no file, nothing thrown every tick', async () => {
    const order = await placed()
    close(order)
    tick()
    fs.rmSync(path.join(temp.dataRoot, 'secrets', EXECUTOR_TOKEN_FILE))
    refuse(order)
    tick()
    expect(said.map((one) => one.lines[0])).toEqual(['متاتریدر لغو سفارش XAUUSD خرید 0.05 را نپذیرفت: متاتریدر به سرور بروکر وصل نبود (کد 10031) — سفارش هنوز در متاتریدر است.'])
    at(60_000)
    tick()
    expect(cancels()).toHaveLength(1)
    expect(reported).toEqual([])
  })

  it('gone after a refusal that was silent (a try to come): no try and no window — said in D-1100; back: the tries resume from the row', async () => {
    const order = await refusedOnce()
    const secrets = path.join(temp.dataRoot, 'secrets')
    fs.rmSync(path.join(secrets, EXECUTOR_TOKEN_FILE))
    at(15_000)
    tick()
    expect(cancels()).toHaveLength(1)
    expect(said).toEqual([])
    createExecutorTokenStore(secrets).write(TOKEN)
    at(20_000)
    tick()
    expect(row(order.id)).toMatchObject({ cancel_try: 2, cancel_at: now.toISOString() })
    expect(reported).toEqual([])
  })
})

/** **A pause is no reason** (PAUSE-1, D-1121; plan §6.2 I8, red-proof 3): the journal's refused cancel is tried again only on its own reasons. */
describe('PAUSE-1 — a pause is no reason to try a cancel again', () => {
  it('a red gate’s try refused, the day no longer red, the day paused: no try, no window', async () => {
    const order = await placed()
    judged = null
    red = true
    tick()
    refuse(order)
    tick()
    red = false
    pauseFrom(temp.db, accountId, now, new Date(now.getTime() + 3_600_000))
    at(20_000)
    tick()
    expect(cancels()).toHaveLength(1)
    expect(said).toEqual([])
  })
})
