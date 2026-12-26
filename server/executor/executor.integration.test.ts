import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  formatAck, formatHeartbeat, type Ack,
} from '../../shared/executor/protocol.ts'
import { parseRequest } from '../../shared/executor/protocol-read.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { REVEAL_HEADER } from '../../shared/secret-reveal.ts'
import { exportJournal } from '../backup/export.ts'
import { accountRoutes } from '../http/account-routes.ts'
import { dayMoodRoutes } from '../http/day-mood-routes.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { countAccountChildren } from '../repository/account-child-counts.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, updateCard } from '../repository/cards.ts'
import { addDayEnd } from '../repository/day-ends.ts'
import { deleteCard, deleteCardPermanently } from '../repository/deleted-cards.ts'
import { countAwaitingDayGate, countLiveOrders, getExecutorOrder, listAllExecutorOrders, listExecutorPositions, listExecutorTicketedPlans, listExecutorTickets } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { withdrawPlan } from '../repository/plan-closures.ts'
import { markTriggered } from '../repository/plan-trigger.ts'
import { addPrepRun } from '../repository/prep.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { pauseFrom } from '../test-support/day-pause.ts'
import { endPause } from '../repository/day-pauses.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { createExecutorPass } from './pass.ts'
import type { ExecutorDeps, SendPreview } from './service.ts'
import { createExecutorTokenStore } from './token-store.ts'
import { NO_QUOTES, type QuoteSource } from '../terminal/quote-source.ts'
import { flatTerminal, type CountingTerminal } from '../test-support/flat-terminal.ts'

/**
 * **A plan sent, answered, and taken back — the journal's side only** (EXEC-1 items 3–7). The EA is played by this
 * file: it writes the answers into a temp folder that stands for `Common\Files\HamrahJournal\exec\`; nothing here
 * goes near his MetaTrader folder (rule 18). The day is the live guard's fixture day — noon on 2026-10-12, broker
 * UTC+3 — and the plan risks 52.00 (50.00 to the stop, two 1.00 commissions).
 *
 * Red-proofs, each against this file alone: a ✖ writing a file; a cancel marked before its file; an answer applied out
 * of order; CANCEL_ALL written twice for one order; a stale judging cancelling.
 */
const LOGIN = 96_440
const TOKEN = 'h4mr4h-t0ken-0123456789'
const NOW = new Date((NOON - 180 * 60) * 1000) // noon on the broker's clock
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const

let temp: TempDb
let folder: string
let files: ExecFiles
let now: Date
let judged: JudgedDay | null
let accountId: string
let reported: unknown[]

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-exec-'))
  files = createExecFiles({ folder, override: true })
  now = NOW
  reported = []
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write(TOKEN)
  judged = judgedOf(facts())
  beat()
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

function judgedOf(guard: GuardFacts, atMs = now.getTime()): JudgedDay {
  // The read's newest XAUUSD opening, two days back: 1.00 for 0.05 lot — what the plan's exit cost reserves. Its deals
  // read at the judging's own moment, as a fresh one is handed on (DEALS-1).
  return { accountId, facts: guard, evaluation: evaluate(guard, []), deals: [deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })], dealsAtMs: atMs, atMs }
}

function beat(ageMs = 5_000, tradeAllowed: boolean | null = true): void {
  fs.writeFileSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), formatHeartbeat({ login: LOGIN, mode: 'DRY_RUN', enabled: true, trade_allowed: tradeAllowed, magic: 26_102_201, version: '1.01' }, '2026-10-12T12:00:00'))
  const at = new Date(now.getTime() - ageMs)
  fs.utimesSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), at, at)
}

type Deps = ExecutorDeps & { files: ExecFiles; token: ReturnType<typeof createExecutorTokenStore>; quotes: QuoteSource; terminal: CountingTerminal }

function deps(over: Partial<Deps> = {}): Deps {
  let serial = 0
  return {
    db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged, now: () => now,
    randomBytes: () => { serial += 1; return Uint8Array.from([serial, 1, 2, 3, 4, 5, 6, 7]) }, quotes: NO_QUOTES, terminal: flatTerminal(LOGIN),
    ...over,
  }
}

const app = (over: Partial<Deps> = {}) => new Hono().route('/api/executor', executorRoutes(deps(over)))
const pass = (over: Partial<Deps> = {}) => createExecutorPass({ ...deps(over), report: (cause) => reported.push(cause) })
const plan = (more: Partial<Card> = {}): Card => createCard(temp.db, makeCard(accountId, { ...PLAN, ...more }), BY_OWNER)
const requests = (): string[] => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).sort()
/** His press; no condition of his is today's rule and no price — the body the dialog sends when he changes nothing (UX-10C). */
const sendIt = (id: string, over: Partial<Deps> = {}, conditions: Record<string, string> = {}) =>
  app(over).request(`/api/executor/plans/${id}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(conditions) })
const blank = { position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null } as const
const answer = (order: Pick<ExecutorOrder, 'id'>, n: number, ack: Partial<Ack> & Pick<Ack, 'status'>, text?: string): void => {
  fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${order.id}-${String(n)}.txt`), text ?? formatAck({ ...blank, order: null, id: order.id, at_broker: '2026-10-12T12:00:05', ...ack }))
}

/** Sent, and answered PLACED — the only state a cancel is written for (M2). */
async function placed(): Promise<ExecutorOrder> {
  const order = await sent()
  answer(order, 1, { status: 'PLACED', order: '385816903', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
  pass().tick()
  return getExecutorOrder(temp.db, order.id) ?? order
}

async function sent(): Promise<ExecutorOrder> {
  const response = await sendIt(plan().id)
  expect(response.status).toBe(201)
  return (await response.json()) as ExecutorOrder
}

describe('the send', () => {
  it('writes ONE whole request — the plan’s numbers at the symbol’s digits, the token, the expiry — and its ledger row', async () => {
    const order = await sent()
    expect(requests()).toEqual([`req-96440-${order.id}.txt`])
    expect(fs.readdirSync(folder).filter((name) => name.includes('.tmp'))).toEqual([])
    expect(parseRequest(fs.readFileSync(path.join(folder, requests()[0] ?? ''), 'utf8'))).toMatchObject({
      op: 'PLACE', id: order.id, login: LOGIN, symbol: 'XAUUSD', side: 'BUY', entry: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05',
      created_broker: '2026-10-12T12:00:00', expires_broker: '2026-10-12T13:00:00', token: TOKEN,
    })
    expect(listAllExecutorOrders(temp.db)).toEqual([expect.objectContaining({ id: order.id, status: 'SENT', risk_minor: 5_200, expires_broker: '2026-10-12T13:00:00' })])
    // Its own end (0078, data-integrity-reviewer's M3): 13:00 on the broker's clock at UTC+3 — the instant, never null.
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ expires_at: '2026-10-12T10:00:00.000Z', replaces: null })
  })

  it('a ✖ writes no file and no row — and the plan is still saved', async () => {
    saveExecRules(temp.db, accountId, { executor_enabled: 0, plan_lapse_minutes: 60 }, INSTANT)
    const response = await sendIt(plan().id)
    expect(response.status).toBe(409)
    expect(((await response.json()) as { verdict: { rows: { gate: string; pass: boolean }[] } }).verdict.rows.find((row) => row.gate === 'S9')?.pass).toBe(false)
    expect(requests()).toEqual([])
    expect(listAllExecutorOrders(temp.db)).toEqual([])
  })

  it('a two-target plan is not sent as one order of its whole volume at the first target — nothing is written (PLAN-PARTS-2)', async () => {
    const parted = plan({ target2_price_scaled: 418_000, part1_lots_hundredths: 3 }).id
    const read = (await (await app().request(`/api/executor/plans/${parted}/preflight`)).json()) as { held?: string; verdict: { sendable: boolean } }
    expect(read.held, 'the dialog’s read says it before the press does').toBe('two-parts')
    expect(read.verdict.sendable, 'refused for its parts alone, not for a gate').toBe(true)
    const response = await sendIt(parted)
    expect(response.status).toBe(400)
    expect(((await response.json()) as { error: string }).error).toContain('two targets')
    expect(requests()).toEqual([])
    expect(listAllExecutorOrders(temp.db)).toEqual([])
  })

  it('the read of a two-target plan shows both halves and their sum, to the cent — and writes nothing (PLAN-PARTS-2, D-1237)', async () => {
    const id = plan({ target_price_scaled: 416_000, target2_price_scaled: 418_000, stop_price_scaled: 414_873, part1_lots_hundredths: 3 }).id
    const { preview, verdict } = (await (await app().request(`/api/executor/plans/${id}/preflight`)).json()) as { preview: SendPreview; verdict: { risk_minor: number; rows: unknown[] } }
    // 1.27 to the stop: 3.81 + 0.60 × 2 = 5.01 and 2.54 + 0.40 × 2 = 3.34 — the plan's own 6.35 + 2.00 = 8.35.
    expect(preview).toMatchObject({
      entry: '4150.00', sl: '4148.73', tp: null, rr_hundredths: null, lots: '0.05', risk_minor: 835,
      halves: [{ tp: '4160.00', lots: '0.03', risk_minor: 501, rr_hundredths: 787 }, { tp: '4180.00', lots: '0.02', risk_minor: 334, rr_hundredths: 2_362 }],
    })
    expect(verdict.risk_minor, 'the rows judge the sum the dialog shows: 501 + 334').toBe(835)
    expect(verdict.rows, 'the ten rows, no more').toHaveLength(10)
    expect(requests()).toEqual([])
    expect(listAllExecutorOrders(temp.db)).toEqual([])
  })

  it('a second send of one plan is S7 ✖ while the first waits — the read and the insert are one synchronous step', async () => {
    const order = await sent()
    const again = await sendIt(order.plan_card_id ?? '')
    expect(again.status).toBe(409)
    expect(((await again.json()) as { verdict: { rows: { gate: string; reason: { key: string } }[] } }).verdict.rows.find((row) => row.gate === 'S7')?.reason.key).toBe('plan-waiting')
    expect(requests()).toHaveLength(1)
  })

  it('a write that fails leaves no file and its row ends UNSENT — never a file without its row (M3)', async () => {
    const failing: ExecFiles = { ...files, writeRequest: () => { throw new Error('disk full') } }
    await expect(sendIt(plan().id, { files: failing })).resolves.toHaveProperty('status', 500)
    expect(requests()).toEqual([])
    expect(listAllExecutorOrders(temp.db)).toEqual([expect.objectContaining({ status: 'UNSENT' })])
    expect(countAccountChildren(temp.db, accountId).live_orders).toBe(0)
  })

  it('a heartbeat 31 s old, or a judging older than three ticks, refuses the send', async () => {
    beat(31_000)
    expect((await sendIt(plan().id)).status).toBe(409)
    beat(5_000)
    judged = judgedOf(facts(), now.getTime() - 16_000)
    expect((await sendIt(plan().id)).status).toBe(409)
    expect(requests()).toEqual([])
  })

  it('the terminal’s «Algo Trading» off — or an EA that does not say — refuses the send before any file (WRAP-3-LIVE item 1)', async () => {
    beat(5_000, false)
    expect((await sendIt(plan().id)).status).toBe(409)
    beat(5_000, null)
    expect((await sendIt(plan().id)).status).toBe(409)
    expect(requests()).toEqual([])
  })

  it('the preflight writes nothing and answers every gate and the numbers', async () => {
    const response = await app().request(`/api/executor/plans/${plan().id}/preflight`)
    const body = (await response.json()) as { verdict: { sendable: boolean; rows: unknown[] }; preview: Record<string, unknown> }
    expect(body.verdict.sendable).toBe(true)
    expect(body.verdict.rows).toHaveLength(10)
    expect(body.preview).toMatchObject({ entry: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05', risk_minor: 5_200, risk_pct_bp: 52, rr_hundredths: 200, expires_broker: '2026-10-12T13:00:00' })
    expect(requests()).toEqual([])
  })
})

/**
 * **A plan made from a prep level waits for «تریگر زد»** (UX-8 A2, D-978): its figures whole or not, the press and the
 * preflight both answer S1 `awaiting-trigger` and no file is written; once stamped, it is sent as any plan. The lock is
 * the server's — the card's missing «ارسال» is not it. Red-proof, this file alone: `awaiting_trigger: false` in
 * `service.ts`'s facts — the prep-born plan was sent before its trigger.
 */
describe('a plan made from a prep level', () => {
  it('is refused at the send and in the preflight until «تریگر زد», with no file — then sent as any plan', async () => {
    const prep = createCard(temp.db, makeCard(accountId, { kind: 'ANALYSIS', body: 'پرپ خودکار 09:30', timeframe: 'M5', day: '2026-10-12', occurred_at: '2026-10-12T10:00:00+03:30' }), BY_OWNER)
    addPrepRun(temp.db, {
      id: randomUUID(), account_id: accountId, broker_day: '2026-10-12', symbol: 'XAUUSD', label: 'UP', ratio_bp: 7_000, move_atr_hundredths: 450,
      atr5_scaled: 427, atr1_scaled: 162, m5_bars: 102, computed_at_broker: '2026-10-12T09:30:00', imported_at: INSTANT, source: 'indicator', card_id: prep.id,
    }, [])
    const born = plan({ analysis_card_id: prep.id, trigger_required: 1 })
    const s1 = async (response: Response) => ((await response.json()) as { verdict: { rows: { gate: string; reason: unknown }[] } }).verdict.rows.find((row) => row.gate === 'S1')?.reason
    const refused = await sendIt(born.id)
    expect(refused.status).toBe(409)
    expect(await s1(refused)).toEqual({ key: 'awaiting-trigger' })
    expect(await s1(await app().request(`/api/executor/plans/${born.id}/preflight`))).toEqual({ key: 'awaiting-trigger' })
    expect(requests()).toEqual([])
    // M1 (data-integrity-reviewer): the link moved away — the lock is the create's fact, and stays.
    updateCard(temp.db, born.id, { analysis_card_id: null }, '2026-10-12T11:10:00+03:30', BY_OWNER)
    expect(await s1(await sendIt(born.id))).toEqual({ key: 'awaiting-trigger' })
    expect(requests()).toEqual([])
    markTriggered(temp.db, born.id, now.toISOString())
    expect((await sendIt(born.id)).status).toBe(201)
    expect(requests()).toHaveLength(1)
  })
})

describe('the EA’s answers', () => {
  it('are applied in their order: a gap or a partial file waits, a duplicate changes nothing', async () => {
    const order = await sent()
    answer(order, 1, { status: 'PLACED', order: '385816903', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05', code: 10_009 })
    answer(order, 2, { status: 'FILLED' }, 'v=1\nid=k3f9x2\nstatus=FILL') // half written
    answer(order, 3, { status: 'EXPIRED' })
    pass().tick()
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'PLACED', order_ticket: 'ORDER:385816903', last_ack_n: 1, retcode: 10_009 })

    answer(order, 2, { status: 'FILLED', order: '385816903', position: '385816903' })
    pass().tick()
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'FILLED', position_ticket: 'POSITION:385816903', last_ack_n: 2 })
    pass().tick() // FILLED is not live: answer 3 is never read
    expect(getExecutorOrder(temp.db, order.id)?.last_ack_n).toBe(2)
  })

  it('a placed order lends the plan its ticket for the day sync — the card itself unchanged', async () => {
    const order = await sent()
    answer(order, 1, { status: 'PLACED', order: '385816903', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
    pass().tick()
    expect(listExecutorTicketedPlans(temp.db, accountId)).toEqual([expect.objectContaining({ id: order.plan_card_id, mt5_ticket: 'ORDER:385816903' })])
    expect(temp.db.prepare('SELECT mt5_ticket FROM cards WHERE id = ?').get(order.plan_card_id)).toEqual({ mt5_ticket: null })
  })

  it('a refusal is kept with its code', async () => {
    const order = await sent()
    answer(order, 1, { status: 'REFUSED', reason: 'TOO_CLOSE' })
    pass().tick()
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'REFUSED', refusal: 'TOO_CLOSE' })
  })

  it('a send the terminal refused keeps its retcode — 10027, «Algo Trading» off, the first live send (WRAP-3-LIVE item 1)', async () => {
    const order = await sent()
    answer(order, 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_027 })
    pass().tick()
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_027 })
  })
})

describe('a plan that closes takes its order back (E-3)', () => {
  it.each([
    ['withdrawn', (card: Card) => { withdrawPlan(temp.db, card.id, { id: randomUUID(), at: INSTANT }, BY_OWNER) }],
    ['deleted', (card: Card) => { deleteCard(temp.db, card.id, INSTANT) }],
    ['marked missed', (card: Card) => { temp.db.prepare('UPDATE cards SET missed_at = ? WHERE id = ?').run('2026-10-12T09:00:00.000Z', card.id) }],
  ])('%s → one CANCEL naming it, PLAN_CLOSED, once', async (_how, close) => {
    const order = await placed()
    close({ id: order.plan_card_id ?? '' } as Card)
    pass().tick()
    pass().tick()
    const cancels = requests().filter((name) => name !== `req-96440-${order.id}.txt`)
    expect(cancels).toHaveLength(1)
    expect(parseRequest(fs.readFileSync(path.join(folder, cancels[0] ?? ''), 'utf8'))).toMatchObject({ op: 'CANCEL', target: order.id, reason: 'PLAN_CLOSED' })
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ cancel_reason: 'PLAN_CLOSED' })
  })
})

describe('E-6: a red day gate removes the live orders — silently, once per order', () => {
  it.each([
    ['R1', 'GATE_R1', () => facts({ deals: [deal({ entry: 'OUT', profit_minor: -20_000 })] })],
    ['R6', 'GATE_R6', () => facts({ settings: { max_trades_per_day: 1 }, deals: [deal({ entry: 'IN' })] })],
    ['R29', 'GATE_R29', () => facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] })],
    ['R9', 'GATE_R9', () => facts({ settings: { budget_bp: 50 } })],
  ])('%s turning red → one CANCEL_ALL with %s', async (_rule, reason, red) => {
    const order = await placed()
    judged = judgedOf(red())
    pass().tick()
    pass().tick()
    const cancels = requests().filter((name) => name !== `req-96440-${order.id}.txt`)
    expect(cancels).toHaveLength(1)
    expect(parseRequest(fs.readFileSync(path.join(folder, cancels[0] ?? ''), 'utf8'))).toMatchObject({ op: 'CANCEL_ALL', reason })
    expect(getExecutorOrder(temp.db, order.id)?.cancel_reason).toBe(reason)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM alert_events').get()).toEqual({ n: 0 })
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM telegram_sends').get()).toEqual({ n: 0 })
  })

  it('his «پایان روز» removes them, judged or not', async () => {
    const order = await placed()
    judged = null
    addDayEnd(temp.db, { id: randomUUID(), account_id: accountId, broker_day: '2026-10-12', ended_at: '2026-10-12T09:00:00.000Z', ended_by: 'MANUAL', end_note: null })
    pass().tick()
    expect(getExecutorOrder(temp.db, order.id)?.cancel_reason).toBe('DAY_END')
  })

  // PAUSE-1 (D-1119; plan §6.2 I4, scope-warden's condition 7): the stop's count is E-6's own set — on a ledger holding one
  // order of each kind that must not be counted, the stop removes exactly the orders it counted: a placed one at its first
  // tick, a sent one at the tick that reads its PLACED (`writeCancel` waits for it, M2; data-integrity-reviewer's note).
  it('the stop\'s count (`countAwaitingDayGate`) is the set E-6 removes — at once, or once MetaTrader has placed it', async () => {
    const placedAs = async (ticket: string): Promise<ExecutorOrder> => {
      const order = await sent()
      answer(order, 1, { status: 'PLACED', order: ticket, type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
      pass().tick()
      return getExecutorOrder(temp.db, order.id) ?? order
    }
    now = new Date(NOW.getTime() - 2 * 3_600_000) // two hours earlier: placed, and past its window by noon
    beat()
    judged = judgedOf(facts())
    const stale = await placedAs('385816901')
    now = NOW
    beat()
    judged = judgedOf(facts())
    const live = await placedAs('385816902')
    const filled = await placedAs('385816903')
    answer(filled, 2, { status: 'FILLED', order: '385816903', position: '385816903' })
    pass().tick()
    const his = await placedAs('385816904')
    expect((await app().request(`/api/executor/orders/${his.id}/cancel`, { method: 'POST' })).status).toBe(201)
    const waiting = await sent() // no answer yet: SENT
    expect(getExecutorOrder(temp.db, filled.id)?.status).toBe('FILLED')
    expect(getExecutorOrder(temp.db, stale.id)).toMatchObject({ status: 'PLACED', cancel_id: null })

    // As the stop's confirmation will read it: `today` on the day-mood sub-app, at this instant.
    const today = await dayMoodRoutes({ db: temp.db, now: () => now, newId: randomUUID }).request(`/accounts/${accountId}/today`)
    const counted = ((await today.json()) as { live_orders: number }).live_orders
    expect(counted).toBe(countAwaitingDayGate(temp.db, accountId, now.getTime()))
    addDayEnd(temp.db, { id: randomUUID(), account_id: accountId, broker_day: '2026-10-12', ended_at: now.toISOString(), ended_by: 'MANUAL', end_note: null })
    pass().tick()
    const removedBy = (): string[] => listAllExecutorOrders(temp.db).filter((order) => order.cancel_reason === 'DAY_END').map((order) => order.id)
    expect(removedBy()).toEqual([live.id])
    answer(waiting, 1, { status: 'PLACED', order: '385816905', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
    pass().tick()
    expect(removedBy().sort()).toEqual([live.id, waiting.id].sort())
    expect(counted).toBe(2)
  })

  it('a judging older than three ticks removes nothing — an unread day is not a red one', async () => {
    const order = await placed()
    judged = judgedOf(facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] }), now.getTime() - 16_000)
    pass().tick()
    expect(requests()).toEqual([`req-96440-${order.id}.txt`])
    expect(getExecutorOrder(temp.db, order.id)?.cancel_id).toBeNull()
  })

  it('a cancel whose file could not be written is not marked — the next tick writes it', async () => {
    const order = await placed()
    judged = judgedOf(facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] }))
    pass({ files: { ...files, writeRequest: () => { throw new Error('EA folder locked') } } }).tick()
    expect(getExecutorOrder(temp.db, order.id)?.cancel_id).toBeNull()
    expect(reported).toHaveLength(1)
    pass().tick()
    expect(getExecutorOrder(temp.db, order.id)?.cancel_reason).toBe('GATE_R29')
  })
})

/**
 * **A plan sent again** (UX-9 item 1 — his ruling narrowing D-713's M1 "one broker order per plan, ever"; D-1013): after
 * its order was removed, expired or refused before sending, the plan is sent again — a second row, a second request.
 * Never beside an order whose end has not been answered, at any age (data-integrity-reviewer S2), never after a refusal
 * that cannot rule out a placed order (M1), never after a fill.
 */
describe('a plan sent again (UX-9)', () => {
  const s7Of = async (response: Response): Promise<string | undefined> =>
    ((await response.json()) as { verdict: { rows: { gate: string; reason: { key: string } }[] } }).verdict.rows.find((row) => row.gate === 'S7')?.reason.key
  const later = (minutes: number): void => {
    now = new Date(NOW.getTime() + minutes * 60_000)
    judged = judgedOf(facts(), now.getTime())
  }
  /** The guard's next read, two seconds after the pass wrote the end — what an end forces (DEALS-1, D-1048). */
  const readAfterEnd = (): void => {
    now = new Date(now.getTime() + 2_000)
    judged = judgedOf(facts(), now.getTime())
  }

  it.each([
    ['expired', (order: ExecutorOrder) => { answer(order, 2, { status: 'EXPIRED' }) }],
    ['removed', (order: ExecutorOrder) => { answer(order, 2, { status: 'REMOVED' }) }],
  ])('after its order %s, it is sent again: a second row and a second request file', async (_how, end) => {
    const first = await placed()
    end(first)
    pass().tick()
    readAfterEnd()
    const again = await sendIt(first.plan_card_id ?? '')
    expect(again.status).toBe(201)
    const second = (await again.json()) as ExecutorOrder
    expect(second.id).not.toBe(first.id)
    expect(requests()).toEqual([`req-96440-${first.id}.txt`, `req-96440-${second.id}.txt`].sort())
    const listed = (await (await app().request(`/api/executor/plans/${first.plan_card_id ?? ''}/orders`)).json()) as ExecutorOrder[]
    expect(listed.map((row) => row.id)).toEqual([second.id, first.id])
  })

  it('after a refusal its check gave before sending, it is sent again', async () => {
    const first = await sent()
    answer(first, 1, { status: 'REFUSED', reason: 'TOO_CLOSE' })
    pass().tick()
    expect((await sendIt(first.plan_card_id ?? '')).status).toBe(201)
  })

  // The placed one first: S10 (D-1209) refuses a second long gold plan while another's send still waits for the EA.
  it('never while its order is waiting for the EA, or placed with no end answered — at any age', async () => {
    const live = await placed()
    const waiting = await sent()
    expect(await s7Of(await sendIt(waiting.plan_card_id ?? ''))).toBe('plan-waiting')
    later(66) // past `LIVE_FOR_MS`: the EA may be off, and a GTC order still in MetaTrader (S2)
    expect(await s7Of(await sendIt(live.plan_card_id ?? ''))).toBe('plan-live')
    expect(await s7Of(await sendIt(waiting.plan_card_id ?? ''))).toBe('plan-waiting')
    expect(requests()).toHaveLength(2)
  })

  it('never while its cancel is not yet answered; once REMOVED, again — and the cancel keeps its moment (0073)', async () => {
    const order = await placed()
    expect((await app().request(`/api/executor/orders/${order.id}/cancel`, { method: 'POST' })).status).toBe(201)
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ cancel_reason: 'OWNER', cancel_at: NOW.toISOString() })
    expect(await s7Of(await sendIt(order.plan_card_id ?? ''))).toBe('plan-cancelling')
    answer(order, 2, { status: 'REMOVED' })
    pass().tick()
    readAfterEnd()
    expect((await sendIt(order.plan_card_id ?? '')).status).toBe(201)
  })

  /**
   * **Not before a read of the day's deals made after its end** (DEALS-1, D-1048): the EA answers REMOVED from the order's
   * state, never from a part fill made while it was off (D-718) — a judging whose deals were read before the end, or at
   * its very moment, cannot say nothing filled. S7 says the day is not read; a read after the end frees it.
   */
  it('not before a deals read made after its end: S7 says the day is not read, and nothing is written', async () => {
    const order = await placed()
    answer(order, 2, { status: 'REMOVED' })
    pass().tick()
    expect(await s7Of(await sendIt(order.plan_card_id ?? ''))).toBe('no-facts') // the read of before the end, at its moment
    judged = { ...judgedOf(facts()), dealsAtMs: now.getTime() - 60_000 } // judged now, its deals read a minute ago
    expect(await s7Of(await sendIt(order.plan_card_id ?? ''))).toBe('no-facts')
    judged = { ...judgedOf(facts()), dealsAtMs: null } // the deals read failed
    expect(await s7Of(await sendIt(order.plan_card_id ?? ''))).toBe('no-facts')
    expect(requests()).toHaveLength(1)
    readAfterEnd()
    expect((await sendIt(order.plan_card_id ?? '')).status).toBe(201)
  })

  it.each([
    ['DUPLICATE_ID', null],
    ['SEND_FAILED', 10_012],
    ['SEND_FAILED', 10_031],
  ] as const)('never after a refusal that cannot rule out a placed order: %s %s', async (reason, code) => {
    const order = await sent()
    answer(order, 1, { status: 'REFUSED', reason, code })
    pass().tick()
    expect(await s7Of(await sendIt(order.plan_card_id ?? ''))).toBe('plan-unknown')
  })

  it('never after a fill', async () => {
    const order = await placed()
    answer(order, 2, { status: 'FILLED', order: '385816903', position: '385816903' })
    pass().tick()
    expect(await s7Of(await sendIt(order.plan_card_id ?? ''))).toBe('plan-filled')
    expect(requests()).toHaveLength(1)
  })

  /**
   * **A fill the row does not say** (data-integrity-reviewer M-B): the EA answers REMOVED or EXPIRED from the order's state,
   * not from a part fill made while it was off (D-718). The day's deals naming the order are a fill (S7), and a trade
   * recorded from the plan closes it (S1) — either way the plan is not sent again.
   */
  it('never after a fill its row does not say: a deal of its order in the day’s read, or a trade recorded from it', async () => {
    const order = await placed()
    answer(order, 2, { status: 'REMOVED' })
    pass().tick()
    // The guard's read holds a deal of that very order (the read's deals, as `onJudged` hands them on).
    const read = judgedOf(facts())
    judged = { ...read, deals: [...read.deals, deal({ entry: 'IN', order: 385_816_903, position_id: 385_816_903 })] }
    expect(await s7Of(await sendIt(order.plan_card_id ?? ''))).toBe('plan-filled')

    judged = judgedOf(facts())
    createCard(temp.db, makeCard(accountId, { ...PLAN, kind: 'TRADE', from_plan_card_id: order.plan_card_id }), BY_OWNER)
    const again = await sendIt(order.plan_card_id ?? '')
    expect(((await again.json()) as { verdict: { rows: { gate: string; reason: { key: string } }[] } }).verdict.rows.find((row) => row.gate === 'S1')?.reason.key).toBe('not-open')
    expect(requests()).toHaveLength(1)
  })
})

describe('the sync’s own orders (UX-9)', () => {
  it('are the executor’s tickets of this login only, and never one a live card holds as its own', async () => {
    const order = await placed()
    expect(listExecutorTickets(temp.db, accountId, LOGIN)).toEqual(['ORDER:385816903'])
    expect(listExecutorTickets(temp.db, accountId, 7_000_001)).toEqual([])
    createCard(temp.db, makeCard(accountId, { ...PLAN, mt5_ticket: 'ORDER:385816903', plan_source: 'PENDING_ORDER' }), BY_OWNER)
    expect(listExecutorTickets(temp.db, accountId, LOGIN)).toEqual([])
    expect(order.plan_card_id).not.toBeNull()
  })
})

describe('data-integrity-reviewer’s cases (D-713)', () => {

  it('M2 — an order still SENT is never cancelled; its PLACED answer is, on the next tick', async () => {
    const order = await sent()
    judged = judgedOf(facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] }))
    pass().tick()
    expect(requests()).toEqual([`req-96440-${order.id}.txt`])
    expect((await app().request(`/api/executor/orders/${order.id}/cancel`, { method: 'POST' })).status).toBe(409)
    answer(order, 1, { status: 'PLACED', order: '385816903', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
    pass().tick() // reads the answer, then cancels it within the same tick
    expect(getExecutorOrder(temp.db, order.id)?.cancel_reason).toBe('GATE_R29')
  })

  it('M5 — the account is not deleted while an order may be live; once it ended, it is', async () => {
    const order = await sent()
    const routes = new Hono().route('/api', accountRoutes({ db: temp.db, now: () => now, mediaRoot: temp.mediaRoot }))
    const refused = await routes.request(`/api/accounts/${accountId}`, { method: 'DELETE' })
    expect(refused.status).toBe(409)
    expect(await refused.json()).toMatchObject({ live_orders: 1 })
    answer(order, 1, { status: 'REFUSED', reason: 'TOO_CLOSE' })
    pass().tick()
    expect((await routes.request(`/api/accounts/${accountId}`, { method: 'DELETE' })).status).toBe(200)
  })

  it('an order older than its window no longer holds anything (the EA never answered)', async () => {
    const order = await sent()
    now = new Date(NOW.getTime() + 66 * 60_000)
    judged = judgedOf(facts(), now.getTime())
    expect(countLiveOrders(temp.db, accountId, now.toISOString())).toBe(0)
    expect(getExecutorOrder(temp.db, order.id)?.status).toBe('SENT')
  })

  it('an order he gave three hours is live for three — by its own end, never the 65 minutes (UX-11A2 item 6)', async () => {
    const response = await sendIt(plan().id, {}, { minutes: '180' })
    expect(response.status).toBe(201)
    const order = (await response.json()) as ExecutorOrder
    expect(order).toMatchObject({ expires_broker: '2026-10-12T15:00:00', expires_at: '2026-10-12T12:00:00.000Z' })
    answer(order, 1, { status: 'PLACED', order: '385816903', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
    pass().tick()
    // Two hours on: still live — it holds the account's delete, and a red gate removes it (E-6, R9's sum).
    now = new Date(NOW.getTime() + 120 * 60_000)
    expect(countLiveOrders(temp.db, accountId, now.toISOString())).toBe(1)
    judged = judgedOf(facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] }), now.getTime())
    pass().tick()
    expect(getExecutorOrder(temp.db, order.id)?.cancel_reason).toBe('GATE_R29')
    // Past its own end and the five minutes for its answer, an unanswered one holds nothing.
    expect(countLiveOrders(temp.db, accountId, new Date(NOW.getTime() + 184 * 60_000).toISOString())).toBe(1)
    expect(countLiveOrders(temp.db, accountId, new Date(NOW.getTime() + 186 * 60_000).toISOString())).toBe(0)
  })

  it('M6 — a plan destroyed for good keeps its order’s row, naming no plan, and the position «از پلن» reads by', async () => {
    const order = await placed()
    answer(order, 2, { status: 'FILLED', order: '385816903', position: '385816903' })
    pass().tick()
    deleteCard(temp.db, order.plan_card_id ?? '', INSTANT)
    deleteCardPermanently(temp.db, temp.mediaRoot, order.plan_card_id ?? '', () => undefined)
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ plan_card_id: null, position_ticket: 'POSITION:385816903' })
    expect(listExecutorPositions(temp.db, accountId)).toEqual(new Set(['POSITION:385816903']))
  })
})

describe('the account’s delete confirmation (rule 6)', () => {
  it('names the orders sent, and the live ones by themselves — deleting the account removes nothing in MetaTrader', async () => {
    const order = await sent()
    expect(countAccountChildren(temp.db, accountId)).toMatchObject({ executor_orders: 1, live_orders: 1 })
    answer(order, 1, { status: 'REFUSED', reason: 'TOO_CLOSE' })
    pass().tick()
    expect(countAccountChildren(temp.db, accountId)).toMatchObject({ executor_orders: 1, live_orders: 0 })
  })
})

describe('«لغو سفارش» and the token', () => {
  it('his cancel names the order, reason OWNER; a second is refused', async () => {
    const order = await placed()
    expect((await app().request(`/api/executor/orders/${order.id}/cancel`, { method: 'POST' })).status).toBe(201)
    expect((await app().request(`/api/executor/orders/${order.id}/cancel`, { method: 'POST' })).status).toBe(409)
    expect(getExecutorOrder(temp.db, order.id)?.cancel_reason).toBe('OWNER')
  })

  it('the token is in no answer, no row and no backup — only its last four', async () => {
    await sent()
    const view = await (await app().request(`/api/executor/accounts/${accountId}`)).text()
    expect(view).toContain('"last4":"6789"')
    expect(view).not.toContain(TOKEN)
    const rows = JSON.stringify(temp.db.prepare('SELECT * FROM executor_orders').all())
    expect(rows).not.toContain(TOKEN)
    expect(JSON.stringify(exportJournal(temp.db, NOW))).not.toContain(TOKEN)
    expect(fs.readdirSync(path.join(temp.dataRoot, 'secrets'))).toEqual(['executor.json'])
  })

  /** UX-7 item 1 (D-846): the one answer that carries it — on his press, from his page, on his machine. */
  it('is read back by the one reveal route, with its header, from this machine only — never cached', async () => {
    await sent()
    const reveal = (headers: Record<string, string>) => app().request('/api/executor/token', { headers })
    const revealed = await reveal({ [REVEAL_HEADER]: '1' })
    expect(revealed.status).toBe(200)
    expect(revealed.headers.get('cache-control')).toBe('no-store')
    expect(await revealed.json()).toEqual({ token: TOKEN })
    for (const refused of [await reveal({}), await reveal({ [REVEAL_HEADER]: '1', host: 'journal.attacker.example:8787' })]) {
      expect(refused.status).toBe(403)
      expect(await refused.text()).not.toContain(TOKEN)
    }
  })

  it('the Settings line names the EA’s heartbeat and the switch', async () => {
    const body = (await (await app().request(`/api/executor/accounts/${accountId}`)).json()) as Record<string, unknown>
    expect(body).toMatchObject({ executor_enabled: 1, login: LOGIN, heartbeat: { mode: 'DRY_RUN', enabled: true, trade_allowed: true, version: '1.01', age_ms: 5_000 }, token: { set: true } })
  })
})

/**
 * **«مکث» on the order path** (PAUSE-1, D-1121; plan §6.2 I7, I8): a send is refused by S6 while the day is paused, writing
 * nothing; and a pause never touches an order — E-6 reads `day_ends` alone, his own cancel stays his.
 */
describe('PAUSE-1 — a send refused while paused; an order never touched by a pause', () => {
  it('I7: a send while paused — S6 «paused» with its end on the broker’s clock; no ledger row, no request file', async () => {
    pauseFrom(temp.db, accountId, now, new Date(now.getTime() + 1_800_000))
    const response = await sendIt(plan().id)
    expect(response.status).toBe(409)
    const body = (await response.json()) as { verdict: { rows: { gate: string; reason: unknown }[] } }
    expect(body.verdict.rows.find((row) => row.gate === 'S6')?.reason).toEqual({ key: 'paused', until_broker_unix: NOON + 1_800 })
    expect(listAllExecutorOrders(temp.db)).toEqual([])
    expect(requests()).toEqual([])
  })

  it('I7: the dialog’s read shows the row — an open pause «until you resume»; once it is over, the send goes', async () => {
    const pause = pauseFrom(temp.db, accountId, now, new Date(NOW.getTime() + 12 * 3_600_000), 'UNTIL_RESUMED')
    const id = plan().id
    const read = (await (await app().request(`/api/executor/plans/${id}/preflight`)).json()) as { verdict: { rows: { gate: string; reason: unknown }[] } }
    expect(read.verdict.rows.find((row) => row.gate === 'S6')?.reason).toEqual({ key: 'paused', until_broker_unix: null })
    expect(endPause(temp.db, pause.id, now.toISOString(), 'OWNER')).toBe(true)
    expect((await sendIt(id)).status).toBe(201)
  })

  it('I8: a paused day with a live order — ten ticks of a fresh, all-green judging write no cancel; his «لغو سفارش» still does', async () => {
    const order = await placed()
    pauseFrom(temp.db, accountId, now, new Date(now.getTime() + 3_600_000))
    for (let tick = 0; tick < 10; tick += 1) {
      now = new Date(now.getTime() + 5_000)
      judged = judgedOf(facts())
      pass().tick()
    }
    expect(requests()).toEqual([`req-96440-${order.id}.txt`])
    expect(getExecutorOrder(temp.db, order.id)?.cancel_id).toBeNull()
    expect((await app().request(`/api/executor/orders/${order.id}/cancel`, { method: 'POST' })).status).toBe(201)
    expect(getExecutorOrder(temp.db, order.id)?.cancel_reason).toBe('OWNER')
  })
})
