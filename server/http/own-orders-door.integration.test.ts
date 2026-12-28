import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { evaluate } from '../../shared/live-guard/evaluate.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { createExecFiles } from '../executor/exec-files.ts'
import { createExecutorTokenStore } from '../executor/token-store.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { settleNotPlaced } from '../repository/executor-settles.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { DEFINITE_REFUSALS } from '../../shared/executor/plan-orders.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { executorRoutes } from './executor-routes.ts'
import { alternativeFilledOf, ownOrdersKeyOf } from './own-orders-door.ts'

/**
 * **The executor's reader as core asks it IS the send dialog's S7** (PLAN-DUP-1, D-1116; data-integrity-reviewer's M1) — for every
 * key it can say, the same plan at the same instant. Nothing here goes near his MetaTrader folder (rule 18).
 *
 * Red-proofs, each against this file alone: the door reading another row than S7; a judging handed over that is not the
 * routes' own; a plan that cannot be read answered as "no-live".
 */
const LOGIN = 96_440
const NOW = new Date((NOON - 180 * 60) * 1000)
const at = (minutes: number): string => new Date(NOW.getTime() + minutes * 60_000).toISOString()

let temp: TempDb
let folder: string
let judged: JudgedDay | null
let accountId: string
let app: Hono

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-door-'))
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  judged = read(0)
  app = new Hono().route('/api/executor', executorRoutes({
    db: temp.db, files: createExecFiles({ folder, override: true }), token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')),
    judgedOf: () => judged, now: () => NOW, randomBytes: () => Uint8Array.from([1, 1, 2, 3, 4, 5, 6, 7]), quotes: NO_QUOTES, terminal: flatTerminal(LOGIN),
  }))
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

/** A judging whose deals read was asked for `minutes` from now; its orders' whole reading, with nothing in it. */
function read(minutes: number): JudgedDay {
  const guard = facts()
  return {
    accountId, facts: guard, evaluation: evaluate(guard, []), atMs: NOW.getTime(), dealsAtMs: NOW.getTime() + minutes * 60_000,
    deals: [deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })],
  }
}

const plan = (more: Partial<Card> = {}): Card => createCard(temp.db, makeCard(accountId, {
  kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000,
  volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30', ...more,
}), BY_OWNER)

let serial = 0
const order = (planId: string, more: Partial<ExecutorOrder>): ExecutorOrder => insertExecutorOrder(temp.db, {
  id: `door${String(++serial).padStart(4, '0')}`, account_id: accountId, plan_card_id: planId, login: LOGIN, status: 'SENT', refusal: null, retcode: null, risk_minor: 5_200,
  expires_broker: '2026-10-12T13:00:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null,
  cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null,
  expiry_kind: 'SPECIFIED', ended_broker: null, ended_cause: null, expires_at: at(60), replaces: null, last_ack_n: 0, created_at: at(-30), updated_at: at(-20), ...more,
})

/** The dialog's own S7 and the door's answer, for the same plan at the same instant. */
async function both(planId: string): Promise<readonly [unknown, string | null]> {
  const response = await app.request(`/api/executor/plans/${planId}/preflight`)
  if (response.status !== 200) return [null, ownOrdersKeyOf(temp.db, planId)]
  const { verdict } = (await response.json()) as { verdict: { rows: { gate: string; reason: { key: string } }[] } }
  return [verdict.rows.find((row) => row.gate === 'S7')?.reason.key, ownOrdersKeyOf(temp.db, planId)]
}

const ENDED = { order_ticket: 'ORDER:385816903', ended_broker: '2026-10-12T11:40:00', last_ack_n: 1 } as const

describe('the door says S7’s key, whatever it is', () => {
  it('no order at all; one waiting; one live; one being cancelled; one filled; one in doubt', async () => {
    const cases: readonly [string, Partial<ExecutorOrder> | null][] = [
      ['no-live', null],
      ['plan-waiting', { status: 'SENT' }],
      ['plan-live', { status: 'PLACED', order_ticket: 'ORDER:385816901', last_ack_n: 1 }],
      ['plan-cancelling', { status: 'PLACED', order_ticket: 'ORDER:385816902', last_ack_n: 1, cancel_id: 'cncl0001', cancel_reason: 'OWNER', cancel_at: at(-1) }],
      ['plan-filled', { status: 'FILLED', order_ticket: 'ORDER:385816904', position_ticket: 'POSITION:385816904', ended_broker: '2026-10-12T11:40:00', last_ack_n: 2 }],
      ['plan-unknown', { status: 'REFUSED', refusal: 'DUPLICATE_ID', last_ack_n: 1 }],
    ]
    for (const [key, row] of cases) {
      const card = plan()
      if (row !== null) order(card.id, row)
      expect(await both(card.id), key).toEqual([key, key])
    }
  })

  it('an order that ended: freed only by a deals read made after it, and by no reading at all', async () => {
    const card = plan()
    order(card.id, { status: 'EXPIRED', ...ENDED })
    expect(await both(card.id)).toEqual(['resend', 'resend'])
    judged = read(-25) // before the end's own row moved
    expect(await both(card.id)).toEqual(['no-facts', 'no-facts'])
    judged = null
    expect(await both(card.id)).toEqual(['no-facts', 'no-facts'])
  })

  it('a judging too old to be trusted is no reading: a ticketed end stays unread', async () => {
    const card = plan()
    order(card.id, { status: 'EXPIRED', ...ENDED })
    judged = { ...read(0), atMs: NOW.getTime() - 16_000 }
    expect(await both(card.id)).toEqual(['no-facts', 'no-facts'])
  })

  it('a doubt settled «در متاتریدر نیست» frees its plan only on a read after the decision', async () => {
    const card = plan()
    const doubt = order(card.id, { status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, ended_broker: '2026-10-12T11:40:00', last_ack_n: 1 })
    expect(settleNotPlaced(temp.db, { id: doubt.id, n: 1, at: at(-10), readAt: at(-11), from: 'SEND_FAILED', by: 'OWNER', definite: DEFINITE_REFUSALS })).toBe(true)
    judged = read(-15)
    expect(await both(card.id)).toEqual(['settle-read', 'settle-read'])
    judged = read(0)
    expect(await both(card.id)).toEqual(['resend', 'resend'])
  })

  it('an alternative of its either/or with a live order', async () => {
    const group = '00000000-0000-4000-8000-00000000aaaa'
    const [a, b] = [plan({ scenario_group_id: group }), plan({ scenario_group_id: group })]
    order(b.id, { status: 'PLACED', order_ticket: 'ORDER:385816905', last_ack_n: 1 })
    expect(await both(a.id)).toEqual(['sibling-live', 'sibling-live'])
  })

  it('an alternative that filled, though the plan’s own live order hides it from the key; none filled, no group, no reader (D-1275)', async () => {
    const group = '00000000-0000-4000-8000-00000000cccc'
    const [a, b, alone] = [plan({ scenario_group_id: group }), plan({ scenario_group_id: group }), plan()]
    order(a.id, { status: 'PLACED', order_ticket: 'ORDER:385816906', last_ack_n: 1 })
    expect([a.id, alone.id].map((id) => alternativeFilledOf(temp.db, id))).toEqual([false, false])
    order(b.id, { status: 'FILLED', order_ticket: 'ORDER:385816907', position_ticket: 'POSITION:385816907', ended_broker: '2026-10-12T11:40:00', last_ack_n: 2 })
    expect(await both(a.id)).toEqual(['plan-live', 'plan-live'])
    expect([a.id, b.id, alone.id].map((id) => alternativeFilledOf(temp.db, id))).toEqual([true, false, false])
    expect(alternativeFilledOf(temp.db, '00000000-0000-4000-8000-0000000000aa')).toBeNull()
  })

  it('a plan that cannot be read — in the bin, or never there — and a journal with no executor: null, never "none"', async () => {
    const card = plan()
    deleteCard(temp.db, card.id, INSTANT)
    expect(await both(card.id)).toEqual([null, null])
    expect(await both('00000000-0000-4000-8000-0000000000aa')).toEqual([null, null])
    const other = makeTempDb()
    expect(ownOrdersKeyOf(other.db, card.id)).toBeNull()
    other.cleanup()
  })
})
