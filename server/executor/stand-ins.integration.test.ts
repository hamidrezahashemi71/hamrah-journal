import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { formatHeartbeat } from '../../shared/executor/protocol.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Deal } from '../../shared/schemas/deal.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { insertExecutorOrder, listOrdersOfPlan } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { closeOwn, insertBrokerClosure, reopenPlan } from '../repository/plan-closures.ts'
import { holdByHand, releaseHandHold } from '../repository/plan-hand-holds.ts'
import { markMissed } from '../repository/plan-missed.ts'
import { setScenario } from '../repository/scenario-groups.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { ownOrdersOfJudged } from './day-facts.ts'
import { createExecFiles } from './exec-files.ts'
import { standInsOf } from './stand-ins.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **A send beside what already stands in the plan's place** (D-1273) — at the route, over a temp journal and a temp folder that
 * stands for MetaTrader's (rule 18). A refusal is S7's one row: 409, no request file, no ledger row, every other gate as it was.
 *
 * Red-proofs, this file alone: a waiting alternative refused; a filled one let through; an end not read yet let through; the hold
 * not read; a released hold still refusing; the deal under an EXPIRED row not read.
 * And of D-1274: the plan's ticket not read; an alternative's hold not read; a released one still refusing; a hold outside the group
 * refusing; the hold dropped once its alternative is closed.
 */
const LOGIN = 96_440
const NOW = new Date((NOON - 180 * 60) * 1000) // noon on the broker's clock
const ago = (minutes: number): string => new Date(NOW.getTime() - minutes * 60_000).toISOString()
const PLAN = { kind: 'PLAN', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const
const SHORT = { ...PLAN, direction: 'SHORT', stop_price_scaled: 416_000, target_price_scaled: 413_000 } as const
const TWO_TARGETS = { target2_price_scaled: 418_000, part1_lots_hundredths: 3 } as const

let temp: TempDb
let folder: string
let accountId: string
let deals: readonly Deal[]
let dealsAtMs: number | null

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-stand-ins-'))
  deals = []
  dealsAtMs = NOW.getTime()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write('h4mr4h-t0ken-0123456789')
  const beat = path.join(folder, `heartbeat-${String(LOGIN)}.txt`)
  fs.writeFileSync(beat, formatHeartbeat({ login: LOGIN, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.01' }, '2026-10-12T12:00:00'))
  fs.utimesSync(beat, NOW, NOW)
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

const judgedOf = (): JudgedDay => {
  const paid = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })
  return { accountId, facts: facts(), evaluation: evaluate(facts(), []), deals: [paid, ...deals], dealsAtMs, atMs: NOW.getTime() }
}
let serial = 0
const app = () => new Hono().route('/api/executor', executorRoutes({
  db: temp.db, files: createExecFiles({ folder, override: true }), token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')),
  judgedOf, now: () => NOW, randomBytes: () => { serial += 1; return Uint8Array.from([serial % 250, 1, 2, 3, 4, 5, 6, 7]) }, quotes: NO_QUOTES, terminal: flatTerminal(LOGIN),
}))
const plan = (more: Partial<Card> = {}): string => createCard(temp.db, makeCard(accountId, { ...PLAN, ...more }), BY_OWNER).id
/** An either/or alternative of the plan: the other side, as he trades it. */
function alternativeOf(planId: string, more: Partial<Card> = {}): string {
  const other = plan({ ...SHORT, ...more })
  setScenario(temp.db, planId, other, { newId: () => testId('group'), at: INSTANT })
  return other
}
const tradeOf = (planId: string): string => createCard(temp.db, makeCard(accountId, { ...SHORT, kind: 'TRADE', from_plan_card_id: planId }), BY_OWNER).id
/** An order of the plan that ended by its time ten minutes ago. */
const orderOf = (planId: string, more: Partial<ExecutorOrder> = {}): ExecutorOrder => insertExecutorOrder(temp.db, {
  id: 'other001', account_id: accountId, plan_card_id: planId, login: LOGIN, status: 'EXPIRED', refusal: null, retcode: null, risk_minor: 5_200,
  expires_broker: '2026-10-12T11:50:00', order_ticket: 'ORDER:9', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null,
  part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED',
  ended_broker: '2026-10-12T11:50:00', ended_cause: null, expires_at: ago(10), replaces: null, last_ack_n: 2, created_at: ago(55), updated_at: ago(10), ...more,
})
const requests = (): number => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).length
const press = async (planId: string) => app().request(`/api/executor/plans/${planId}/send`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })

async function refusedWith(planId: string, key: string): Promise<void> {
  const before = [requests(), listOrdersOfPlan(temp.db, planId).length]
  const response = await press(planId)
  expect(response.status, key).toBe(409)
  const { verdict } = (await response.json()) as { verdict: { rows: { gate: string; pass: boolean; reason: { key: string } }[] } }
  expect(verdict.rows.filter((row) => !row.pass).map((row) => [row.gate, row.reason.key])).toEqual([['S7', key]])
  const dialog = (await (await app().request(`/api/executor/plans/${planId}/preflight`)).json()) as { verdict: unknown }
  expect(dialog.verdict, 'the dialog reads what the press is judged by').toEqual(verdict)
  expect([requests(), listOrdersOfPlan(temp.db, planId).length], 'nothing written').toEqual(before)
}
async function sentAs(planId: string, files = 1): Promise<void> {
  const before = requests()
  const response = await press(planId)
  expect([response.status, response.status === 201 ? '' : await response.text()]).toEqual([201, ''])
  expect(requests() - before).toBe(files)
}

describe('an either/or alternative that filled', () => {
  it('by the trade recorded from it — and none is refused for a trade of another scenario’s plan', async () => {
    const [one, another] = [plan(), plan()]
    const other = alternativeOf(one)
    alternativeOf(another)
    tradeOf(other)
    await refusedWith(one, 'sibling-filled')
    await sentAs(another)
  })

  it('by its order’s own row, with no trade recorded, and with its trade in the bin', async () => {
    const one = plan()
    const other = alternativeOf(one)
    orderOf(other, { status: 'FILLED', position_ticket: 'POSITION:9', ended_broker: null })
    await refusedWith(one, 'sibling-filled')
    deleteCard(temp.db, tradeOf(other), INSTANT)
    await refusedWith(one, 'sibling-filled')
  })

  it('by a deal of the day under a row that says EXPIRED (D-718), and by an order or a position he linked himself', async () => {
    const [one, two, three] = [plan(), plan(), plan()]
    orderOf(alternativeOf(one))
    alternativeOf(two, { mt5_ticket: 'ORDER:9' })
    alternativeOf(three, { mt5_ticket: 'POSITION:10' })
    deals = [deal({ entry: 'IN', order: 9, broker_time_unix: NOON - 1_200 })]
    for (const id of [one, two, three]) await refusedWith(id, 'sibling-filled')
  })

  it('one alternative ended and not read, another filled: the fill is what it says; with no judging at all, a recorded fill is still one', async () => {
    const one = plan()
    orderOf(alternativeOf(one), { updated_at: NOW.toISOString() })
    const filled = alternativeOf(one)
    await refusedWith(one, 'sibling-unread')
    tradeOf(filled)
    await refusedWith(one, 'sibling-filled')
    expect(standInsOf(ownOrdersOfJudged, temp.db, { id: one, account_id: accountId, scenario_group_id: 'any', mt5_ticket: null }, null).alternative).toBe('filled')
  })

  it('a two-target plan is refused whole: neither half is written; with nothing in its place both are', async () => {
    const one = plan(TWO_TARGETS)
    tradeOf(alternativeOf(one))
    await refusedWith(one, 'sibling-filled')
    await sentAs(plan(TWO_TARGETS), 2)
  })

  it('and a plan closed, then «باز کردن دوباره»: its send is this same send', async () => {
    const one = plan()
    tradeOf(alternativeOf(one))
    closeOwn(temp.db, one, 'WITHDRAWN', { id: testId('closure'), at: ago(5) }, BY_OWNER)
    reopenPlan(temp.db, one, BY_OWNER, INSTANT)
    await refusedWith(one, 'sibling-filled')
  })
})

describe('an alternative that has not filled', () => {
  it('open, closed, his own order still waiting, or ended unfilled and read since: it refuses nothing', async () => {
    const [open, shut, waiting, over] = [plan(), plan(), plan(), plan()]
    alternativeOf(open)
    closeOwn(temp.db, alternativeOf(shut), 'WITHDRAWN', { id: testId('closure'), at: ago(5) }, BY_OWNER)
    alternativeOf(waiting, { mt5_ticket: 'ORDER:9' })
    orderOf(alternativeOf(over))
    for (const id of [open, shut, waiting, over]) {
      await sentAs(id)
      temp.db.prepare("UPDATE executor_orders SET status = 'UNSENT' WHERE plan_card_id = ?").run(id) // out of the next one's way (S10)
    }
  })

  it('with an order that ended and no read of the deals since: refused until the read — «not known» is not «not filled»', async () => {
    const one = plan()
    orderOf(alternativeOf(one), { updated_at: ago(1) })
    dealsAtMs = NOW.getTime() - 2 * 60_000
    await refusedWith(one, 'sibling-unread')
    dealsAtMs = null
    await refusedWith(one, 'sibling-unread')
    dealsAtMs = NOW.getTime()
    await sentAs(one)
  })

  it('a fill known by a deal is not forgotten when the read falls behind another end: it still refuses', async () => {
    const one = plan()
    orderOf(alternativeOf(one))
    deals = [deal({ entry: 'IN', order: 9, broker_time_unix: NOON - 1_200 })]
    await refusedWith(one, 'sibling-filled')
    dealsAtMs = null // `answering`: any order of the account has ended since
    await refusedWith(one, 'sibling-unread')
  })
})

describe('«دستی گذاشتم»', () => {
  it('refuses while it stands; released, the plan is sent; held again, refused again', async () => {
    const [one, two] = [plan(), plan({ ...SHORT })]
    holdByHand(temp.db, one, ago(4))
    await refusedWith(one, 'by-hand')
    releaseHandHold(temp.db, one, ago(3))
    await sentAs(one)
    holdByHand(temp.db, two, ago(4))
    releaseHandHold(temp.db, two, ago(3))
    holdByHand(temp.db, two, ago(2))
    await refusedWith(two, 'by-hand')
  })

  it('on an either/or alternative refuses this plan too (D-1274): released, it is sent; held again, refused again', async () => {
    const [one, two] = [plan(), plan({ ...SHORT })] // the other side: out of S10's way once the first is sent
    const [other, second] = [alternativeOf(one), alternativeOf(two)]
    holdByHand(temp.db, other, ago(4))
    await refusedWith(one, 'sibling-by-hand')
    releaseHandHold(temp.db, other, ago(3))
    await sentAs(one)
    holdByHand(temp.db, second, ago(4))
    releaseHandHold(temp.db, second, ago(3))
    holdByHand(temp.db, second, ago(2))
    await refusedWith(two, 'sibling-by-hand')
  })

  it('and in every state of that alternative: put aside, lapsed, missed, linked to an order that waits, or that MetaTrader ended', async () => {
    const [shut, lapsed, missed, linked, ended] = [plan(), plan(), plan(), plan(), plan()]
    const held = (planId: string, more: Partial<Card> = {}): string => {
      const other = alternativeOf(planId, more)
      holdByHand(temp.db, other, ago(20))
      return other
    }
    closeOwn(temp.db, held(shut), 'WITHDRAWN', { id: testId('closure'), at: ago(5) }, BY_OWNER)
    closeOwn(temp.db, held(lapsed), 'LAPSED', { id: testId('closure'), at: ago(5) }, BY_OWNER)
    markMissed(temp.db, held(missed), { utc: ago(5), withOffset: ago(5) }, BY_OWNER)
    held(linked, { mt5_ticket: 'ORDER:21' })
    const over = held(ended, { mt5_ticket: 'ORDER:22' })
    insertBrokerClosure(temp.db, { id: testId('closure'), card_id: over, order_ticket: 'ORDER:22', order_state: 'CANCELED', broker_time: '2026-10-12T11:50:00', closed_at: ago(10), created_at: ago(9) }, BY_OWNER)
    for (const id of [shut, lapsed, missed, linked, ended]) await refusedWith(id, 'sibling-by-hand')
    releaseHandHold(temp.db, over, ago(1))
    await sentAs(ended)
  })

  it('on a plan that is no alternative of it refuses nothing; a two-target plan is refused whole', async () => {
    const [alone, grouped, parts] = [plan(), plan(), plan(TWO_TARGETS)]
    holdByHand(temp.db, plan({ ...SHORT }), ago(4)) // linked to none
    alternativeOf(grouped)
    holdByHand(temp.db, alternativeOf(parts), ago(4))
    await refusedWith(parts, 'sibling-by-hand')
    for (const id of [alone, grouped]) {
      await sentAs(id)
      temp.db.prepare("UPDATE executor_orders SET status = 'UNSENT' WHERE plan_card_id = ?").run(id) // out of the next one's way (S10)
    }
  })
})

describe('a plan that holds a MetaTrader ticket itself (D-1274)', () => {
  it('an order’s or a position’s: refused, held by hand or not, with two targets whole; its unlinked neighbour is sent', async () => {
    const [order, position, held, parts] = [plan({ mt5_ticket: 'ORDER:31' }), plan({ mt5_ticket: 'POSITION:32' }), plan({ mt5_ticket: 'ORDER:33' }), plan({ ...TWO_TARGETS, mt5_ticket: 'ORDER:34' })]
    holdByHand(temp.db, held, ago(4))
    for (const id of [order, position, held, parts]) await refusedWith(id, 'ticketed')
    await sentAs(plan())
  })

  it('the journal’s own order on its ledger row is no ticket of the card: ended unfilled, the plan is sent again', async () => {
    const one = plan()
    orderOf(one, { order_ticket: 'ORDER:41' })
    await sentAs(one)
  })
})
