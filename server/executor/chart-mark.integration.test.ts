import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { formatAck, type Ack } from '../../shared/executor/protocol.ts'
import { drawsNothing } from '../../shared/plan-lines/input.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { createAccount } from '../repository/accounts.ts'
import { getCard, createCard } from '../repository/cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { chartLinesOfCard, setChartLines, setShowOnChart } from '../repository/plan-chart.ts'
import { makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { createExecutorPass } from './pass.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **An ended order's lines leave the chart; a placed one's come back** (UX-11 item 2, reading (B) as he ruled it; D-1031).
 * The EA is played by this file, into a temp folder (rule 18). An unsent plan keeps whatever he switched (its preview);
 * a placement switches it on; an expiry, a cancel or a price removal switches it off — unless another order of the plan
 * is live; a refusal changes nothing. Red-proofs, each against this file alone: `followChart` not called — "placed, on"
 * red; its "another order is live" check taken out — "not while another is live" red.
 */
const LOGIN = 96_440
let temp: TempDb
let folder: string
let files: ExecFiles
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  defineForEveryNewAccount(temp.db)
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-exec-chart-'))
  files = createExecFiles({ folder, override: true })
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

const pass = () => createExecutorPass({
  db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => null, now: () => new Date('2026-11-19T09:00:00.000Z'),
  randomBytes: () => Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]), report: (cause) => { throw cause },
})

function plan(): Card {
  return createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, {
    day: '2026-11-19', occurred_at: '2026-11-19T11:30:00+03:30', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, volume_lots_hundredths: 10,
    stop_price_scaled: null, target_price_scaled: null,
  }), { by: 'owner' })
}

function sent(planId: string, id: string): ExecutorOrder {
  return insertExecutorOrder(temp.db, {
    id, account_id: accountId, plan_card_id: planId, login: LOGIN, status: 'SENT', refusal: null, retcode: null, risk_minor: 5_000,
    expires_broker: '2026-11-19T11:00:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null,
    cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null, last_ack_n: 0,
    created_at: '2026-11-19T08:30:00.000Z', updated_at: '2026-11-19T08:30:00.000Z',
  })
}

const blank = { position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null } as const
function answer(id: string, n: number, ack: Partial<Ack> & Pick<Ack, 'status'>): void {
  fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${id}-${String(n)}.txt`), formatAck({ ...blank, order: null, id, at_broker: '2026-11-19T11:00:05', ...ack }))
}
const placedAck = { status: 'PLACED', order: '385816903', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.10' } as const
const mark = (planId: string): number | null | undefined => getCard(temp.db, planId)?.show_on_chart

describe('the chart follows the order', () => {
  it('placed, on — whatever he had switched; expired, off', () => {
    const one = plan()
    expect(mark(one.id)).toBe(0)
    sent(one.id, 'order001')
    answer('order001', 1, placedAck)
    pass().tick()
    expect(mark(one.id)).toBe(1)
    answer('order001', 2, { status: 'EXPIRED' })
    pass().tick()
    expect(mark(one.id)).toBe(0)
  })

  it('cancelled or removed by its price, off; a refusal changes nothing — his preview stays', () => {
    const one = plan()
    sent(one.id, 'order002')
    answer('order002', 1, placedAck)
    answer('order002', 2, { status: 'REMOVED' })
    pass().tick()
    expect(mark(one.id)).toBe(0)

    const previewed = plan()
    setShowOnChart(temp.db, previewed.id, true) // his preview of a plan not yet placed (reading B)
    sent(previewed.id, 'order003')
    answer('order003', 1, { status: 'REFUSED', reason: 'TOO_CLOSE' })
    pass().tick()
    expect(mark(previewed.id)).toBe(1)
  })

  it('not while another order of the plan is live — an older order’s late end clears nothing', () => {
    const one = plan()
    sent(one.id, 'order004')
    sent(one.id, 'order005')
    answer('order005', 1, placedAck)
    pass().tick()
    expect(mark(one.id)).toBe(1)
    answer('order004', 1, { status: 'EXPIRED' })
    pass().tick()
    expect(mark(one.id)).toBe(1)
  })

  it('never touches the lines he switched in «پنل پلن‌ها»: placed, on with his set; ended, off with it kept (UX-11 item 3, D-1068)', () => {
    const one = plan()
    const set = { entry: true, stop: false, target: true }
    expect(setChartLines(temp.db, one.id, set, drawsNothing, '2026-11-19T08:20:00.000Z')).toEqual({ show_on_chart: 1, chart_lines: set })
    setShowOnChart(temp.db, one.id, false)
    sent(one.id, 'order006')
    answer('order006', 1, placedAck)
    pass().tick()
    expect(mark(one.id)).toBe(1)
    expect(chartLinesOfCard(temp.db, one.id)).toEqual(set)
    answer('order006', 2, { status: 'EXPIRED' })
    pass().tick()
    expect(mark(one.id)).toBe(0)
    expect(chartLinesOfCard(temp.db, one.id)).toEqual(set)
  })
})
