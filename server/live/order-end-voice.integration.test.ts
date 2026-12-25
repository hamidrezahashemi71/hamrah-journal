import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Ack } from '../../shared/executor/protocol.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { localDateTime } from '../../shared/time.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { markCancelled, markCancelRefused } from '../repository/executor-cancels.ts'
import { applyAck, insertExecutorOrder } from '../repository/executor-orders.ts'
import { getVoices, saveVoice } from '../repository/guard-settings.ts'
import { listFreshOrderEnds } from '../repository/order-ends.ts'
import { makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { loopTick } from './loop.ts'
import { createOrderEndVoice, type OrderEndDoor } from './order-end-voice.ts'

/**
 * **An order that ended unfilled is told — once, from the journal's own rows** (ORDER-END-1 part 2, D-1138; data-integrity-
 * reviewer's M2 and m1 on the plan). A temp journal; the ends written by the executor's own repository writes (`applyAck`, the
 * cancels); the door a stand-in that records. The order: sent 12:31 broker, its time 14:00 broker (UTC+2: 12:00Z), ended at
 * 13:10:54 broker = 11:10:54Z; the server started 11:00Z; the listener runs at 11:11Z.
 */
const LOGIN = 96_938
const AT = '2026-12-04T11:10:58.000Z'
const STARTED = Date.parse('2026-12-04T11:00:00.000Z')
const NOW = new Date('2026-12-04T11:11:00.000Z')
const HIS_MINUTE = localDateTime('2026-12-04T11:10:54.000Z').slice(11, 16)

let temp: TempDb
let accountId: string
let said: Parameters<OrderEndDoor['say']>[0][]
beforeEach(() => {
  temp = makeTempDb()
  defineForEveryNewAccount(temp.db)
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  said = []
})
afterEach(() => { temp.cleanup() })

const door: OrderEndDoor = { say: (request) => { said.push(request) } }
const voiceOf = (startedAtMs = STARTED, over: Partial<Parameters<typeof createOrderEndVoice>[0]> = {}) => createOrderEndVoice({
  freshOrderEnds: (sinceMs) => listFreshOrderEnds(temp.db, sinceMs), soundOn: (id) => getVoices(temp.db, id).order_end_sound === 1,
  door, language: () => 'fa', startedAtMs, ...over,
})

function plan(direction: 'LONG' | 'SHORT' = 'LONG') {
  return createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, {
    day: '2026-12-04', occurred_at: '2026-12-04T14:00:00+03:30', symbol: 'XAUUSD', direction, entry_price_scaled: 356_000, volume_lots_hundredths: 10,
    stop_price_scaled: null, target_price_scaled: null,
  }), BY_OWNER)
}

function placed(planId: string, id: string, over: Partial<ExecutorOrder> = {}): ExecutorOrder {
  return insertExecutorOrder(temp.db, {
    id, account_id: accountId, plan_card_id: planId, login: LOGIN, status: 'PLACED', refusal: null, retcode: null, risk_minor: 5_000,
    expires_broker: '2026-12-04T14:00:00', expires_at: '2026-12-04T12:00:00.000Z', order_ticket: 'ORDER:385816903', position_ticket: null,
    cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null,
    cancel_at: null, cancel_price: '3564.50', cancel_when: 'GE', expiry_kind: null, ended_broker: null, ended_cause: null, replaces: null, last_ack_n: 1,
    created_at: '2026-12-04T10:31:00.000Z', updated_at: '2026-12-04T10:31:05.000Z', ...over,
  })
}

const ACK = { position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null, order: '385816903' } as const
const end = (id: string, ack: Partial<Ack> & Pick<Ack, 'status'>, at = AT, atBroker = '2026-12-04T13:10:54'): void => {
  expect(applyAck(temp.db, id, 2, { ...ACK, id, at_broker: atBroker, ...ack }, at)).toBe(true)
}

describe('told once, in his words, with its own sound', () => {
  it('E-1 removed by its price condition: one window — his minute, the why, the order, the plan’s ref; timed, its own sound', () => {
    const one = plan()
    placed(one.id, 'ok5yc39q')
    end('ok5yc39q', { status: 'REMOVED', cause: 'PRICE' })
    const voice = voiceOf()
    voice.afterGuard(NOW)
    expect(said).toEqual([{
      lines: [`${HIS_MINUTE} · برداشته شد: Bid به 3564.50 رسید · XAUUSD خرید · ${one.ref ?? ''}`], quiet: '13:10 بروکر', mark: 'none', stay: 'timed', sound: 'end',
    }])
    voice.afterGuard(new Date(NOW.getTime() + 5_000))
    expect(said).toHaveLength(1)
  })

  it('E-2 the day’s gate cancels two at once (E-6): one window, a line each, one sound', () => {
    const a = plan()
    const b = plan('SHORT')
    placed(a.id, 'order001')
    placed(b.id, 'order002', { cancel_price: null, cancel_when: null })
    expect(markCancelled(temp.db, ['order001', 'order002'], 'cancel01', 'GATE_R1', '2026-12-04T11:10:50.000Z')).toEqual(['order001', 'order002'])
    end('order001', { status: 'REMOVED' })
    end('order002', { status: 'REMOVED' })
    voiceOf().afterGuard(NOW)
    expect(said).toHaveLength(1)
    expect(said[0]?.lines).toEqual([
      `${HIS_MINUTE} · لغو شد: حد ضرر روزانه · XAUUSD خرید · ${a.ref ?? ''}`,
      `${HIS_MINUTE} · لغو شد: حد ضرر روزانه · XAUUSD فروش · ${b.ref ?? ''}`,
    ])
  })

  it('E-5 the plan closed and in the bin: still told, named by its ref (its plan read in every state)', () => {
    const one = plan()
    placed(one.id, 'order003', { cancel_price: null, cancel_when: null })
    markCancelled(temp.db, ['order003'], 'cancel02', 'PLAN_CLOSED', '2026-12-04T11:10:50.000Z')
    expect(deleteCard(temp.db, one.id, '2026-12-04T11:10:51.000Z')).not.toBeNull()
    end('order003', { status: 'REMOVED' })
    voiceOf().afterGuard(NOW)
    expect(said[0]?.lines).toEqual([`${HIS_MINUTE} · لغو شد: پلن بسته شد · XAUUSD خرید · ${one.ref ?? ''}`])
  })

  it('expired: told, though his own cancel was refused before it (data-integrity-reviewer’s M2)', () => {
    const one = plan()
    placed(one.id, 'order004')
    markCancelled(temp.db, ['order004'], 'cancel03', 'OWNER', '2026-12-04T11:05:00.000Z')
    expect(markCancelRefused(temp.db, 'cancel03', 'STALE', null, '2026-12-04T11:05:10.000Z')).toBe(1)
    end('order004', { status: 'EXPIRED' })
    voiceOf().afterGuard(NOW)
    expect(said[0]?.lines).toEqual([`${HIS_MINUTE} · منقضی شد · XAUUSD خرید · ${one.ref ?? ''}`])
  })
})

describe('never told', () => {
  it('E-3 his own cancel', () => {
    placed(plan().id, 'order005', { cancel_price: null, cancel_when: null })
    markCancelled(temp.db, ['order005'], 'cancel04', 'OWNER', '2026-12-04T11:10:50.000Z')
    end('order005', { status: 'REMOVED' })
    voiceOf().afterGuard(NOW)
    expect(said).toEqual([])
  })

  // data-integrity-reviewer's m-b (the plan's m3): through the SQL, a row with no cancel at all reaches the rule — and is not told.
  it('removed by hand in MetaTrader, or by the broker — no cause, no cancel: the EA cannot say who', () => {
    placed(plan().id, 'order014', { cancel_price: null, cancel_when: null })
    end('order014', { status: 'REMOVED' })
    expect(listFreshOrderEnds(temp.db, STARTED).map((row) => [row.id, row.cancel_reason, row.ended_cause])).toEqual([['order014', null, null]])
    voiceOf().afterGuard(NOW)
    expect(said).toEqual([])
  })

  it('E-6 a refused send, and an order with a doubt (EXEC-SENT-1 says it)', () => {
    const one = plan()
    placed(one.id, 'order006', { status: 'SENT', order_ticket: null, last_ack_n: 0 })
    expect(applyAck(temp.db, 'order006', 1, { ...ACK, order: null, id: 'order006', at_broker: '2026-12-04T13:10:54', status: 'REFUSED', reason: 'TOO_CLOSE' }, AT)).toBe(true)
    placed(one.id, 'order007', { doubt: 'SEND_FAILED', settled_by: 'JOURNAL', settled_at: '2026-12-04T11:00:30.000Z' })
    end('order007', { status: 'EXPIRED' })
    voiceOf().afterGuard(NOW)
    expect(said).toEqual([])
  })

  it('E-7 his switch off: nothing — and turning it on never tells it late', () => {
    saveVoice(temp.db, accountId, 'order_end_sound', false, AT)
    placed(plan().id, 'order008')
    end('order008', { status: 'REMOVED', cause: 'PRICE' })
    const voice = voiceOf()
    voice.afterGuard(NOW)
    saveVoice(temp.db, accountId, 'order_end_sound', true, AT)
    voice.afterGuard(new Date(NOW.getTime() + 5_000))
    expect(said).toEqual([])
  })

  it('E-8 a restart: an end written before it — and an old end a cancel’s refusal wrote again after it (m1)', () => {
    placed(plan().id, 'order009')
    end('order009', { status: 'REMOVED', cause: 'PRICE' }, '2026-12-04T10:59:50.000Z', '2026-12-04T12:59:48')
    const one = plan()
    placed(one.id, 'order010')
    markCancelled(temp.db, ['order010'], 'cancel05', 'OWNER', '2026-12-04T10:59:40.000Z')
    end('order010', { status: 'REMOVED', cause: 'PRICE' }, '2026-12-04T10:59:52.000Z', '2026-12-04T12:59:50')
    expect(markCancelRefused(temp.db, 'cancel05', 'STALE', null, '2026-12-04T11:00:20.000Z')).toBe(1) // updated_at after the start
    voiceOf().afterGuard(new Date('2026-12-04T11:00:30.000Z'))
    expect(said).toEqual([])
  })

  it('E-9 a catch-up: an end of three minutes ago written now', () => {
    placed(plan().id, 'order011')
    end('order011', { status: 'EXPIRED' }, AT, '2026-12-04T13:08:00')
    voiceOf().afterGuard(NOW)
    expect(said).toEqual([])
  })
})

describe('where it runs', () => {
  it('E-10 after the executor’s pass in the same loop tick — and a door that throws stops none after it', async () => {
    const one = plan()
    placed(one.id, 'order012')
    placed(one.id, 'order013')
    const reports: unknown[] = []
    let throws = true
    const voice = voiceOf(STARTED, { door: { say: (request) => { if (throws) { throws = false; throw new Error('no window') } said.push(request) } } })
    const writeEnd = (id: string) => () => { end(id, { status: 'REMOVED', cause: 'PRICE' }) }
    await loopTick({ passes: [['executor', writeEnd('order012')]], guard: { tick: () => Promise.resolve() }, on: true, after: [() => { voice.afterGuard(NOW) }], report: (cause) => { reports.push(cause) } })()
    expect(reports).toHaveLength(1)
    await loopTick({ passes: [['executor', writeEnd('order013')]], guard: { tick: () => Promise.resolve() }, on: true, after: [() => { voice.afterGuard(NOW) }], report: (cause) => { reports.push(cause) } })()
    expect(said.map((request) => request.lines.length)).toEqual([1])
  })

  it('E-11 the listener is handed no `Db` and imports no repository; no file of server/executor/ knows it — not on the order path', () => {
    const source = readFileSync(fileURLToPath(new URL('./order-end-voice.ts', import.meta.url)), 'utf8')
    expect(source).not.toMatch(/from '\.\.\/repository\//)
    expect(source).not.toMatch(/from '\.\.\/db\//)
    expect(source).not.toMatch(/^import[^\n]*\bDb\b/m)
    expect(source).not.toMatch(/:\s*Db\b/)
    expect(source).not.toMatch(/from '[^']*executor\//)
    const executor = fileURLToPath(new URL('../executor/', import.meta.url))
    const knowing = readdirSync(executor).filter((name) => name.endsWith('.ts') && /order-end|order-ends/.test(readFileSync(`${executor}${name}`, 'utf8')))
    expect(knowing).toEqual([])
  })
})
