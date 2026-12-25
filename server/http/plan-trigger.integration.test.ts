import { randomUUID } from 'node:crypto'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { addPrepRun } from '../repository/prep.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **«تریگر زد» over http** (UX-8 A2, the owner's ruling of 2026-11-12, D-978). A plan made from a prep level carries
 * `trigger_required`, asked for at its create and allowed only with the prep card it names; `POST /api/cards/:id/trigger`
 * stamps the instant on such a plan and nothing else; `DELETE` is his 15-second undo, refused once a request for the
 * plan reached the EA. Not a card edit: `updated_at` stays.
 *
 * The data-integrity review's two (M1, M2): the lock is the create's fact, so moving the plan's link — a patch, a
 * detach — never lifts it, and the 90-minute auto-link never puts it on an ordinary plan.
 *
 * Red-proofs, each against this file alone: the required check taken out of `triggerRefusal` (a hand plan was stamped);
 * the order check taken out of `untriggerRefusal` (a sent plan's trigger was taken back); `assertTriggerRequiredAllowed`
 * emptied (a flag with no prep card was kept).
 */
const DAY = '2026-11-11'
const NOW = new Date('2026-11-11T08:12:30Z') // 11:42:30 Tehran

let temp: TempDb
let accountId: string
let prepCardId: string
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 })).id
  prepCardId = createCard(temp.db, makeCard(accountId, { kind: 'ANALYSIS', body: 'پرپ خودکار 09:30', timeframe: 'M5', day: DAY, occurred_at: `${DAY}T11:00:00+03:30`, analysis_symbol: 'XAUUSD' }), BY_OWNER).id
  addPrepRun(temp.db, {
    id: randomUUID(), account_id: accountId, broker_day: DAY, symbol: 'XAUUSD', label: 'UP', ratio_bp: 7_000, move_atr_hundredths: 450,
    atr5_scaled: 427, atr1_scaled: 162, m5_bars: 102, computed_at_broker: `${DAY}T09:30:00`, imported_at: INSTANT, source: 'indicator', card_id: prepCardId,
  }, [])
})
afterEach(() => { temp.cleanup() })

const app = () => createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => NOW })
const send = (path: string, method: string, body?: unknown) =>
  app().request(path, { method, ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) })
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', day: DAY, occurred_at: `${DAY}T11:05:00+03:30`, body: 'ورود ≈ 4134.19' } as const
async function created(body: Record<string, unknown>): Promise<{ status: number; card: Card }> {
  const response = await send('/api/cards', 'POST', { account_id: accountId, ...PLAN, ...body })
  return { status: response.status, card: (await response.json()) as Card }
}
const prepPlan = async (): Promise<Card> => (await created({ analysis_card_id: prepCardId, trigger_required: 1 })).card
const press = (id: string, method: 'POST' | 'DELETE') => send(`/api/cards/${id}/trigger`, method)

describe('the create', () => {
  it('keeps the lock on a plan made from the prep card — and refuses it with no prep card behind it', async () => {
    expect((await prepPlan()).trigger_required).toBe(1)
    const other = createCard(temp.db, makeCard(accountId, { kind: 'ANALYSIS', body: 'my read', timeframe: 'M5', day: DAY }), BY_OWNER)
    expect(await created({ trigger_required: 1 })).toMatchObject({ status: 400 })
    expect(await created({ analysis_card_id: other.id, trigger_required: 1 })).toMatchObject({ status: 400 })
  })

  // M2: the 90-minute auto-link (or his own «تحلیل» choice) draws an ordinary plan from the prep card — the link alone
  // never makes the lock; only «ساخت #plan» on a prep level asks for it.
  it('never puts it on an ordinary plan drawn from the prep card (M2)', async () => {
    const { card } = await created({ analysis_card_id: prepCardId, entry_price_scaled: 413_419, stop_price_scaled: 412_992, target_price_scaled: 413_846 })
    expect(card).toMatchObject({ analysis_card_id: prepCardId, trigger_required: null })
    expect(await (await press(card.id, 'POST')).json()).toEqual({ error: 'only a plan made from a prep level waits for its trigger' })
  })
})

describe('the press', () => {
  it('stamps the instant on a prep plan — not a card edit', async () => {
    const plan = await prepPlan()
    expect((await press(plan.id, 'POST')).status).toBe(201)
    expect(getCard(temp.db, plan.id)).toMatchObject({ triggered_at: NOW.toISOString(), updated_at: plan.updated_at })
  })

  it('refuses a second press and a plan no longer open — each a sentence', async () => {
    const plan = await prepPlan()
    await press(plan.id, 'POST')
    expect(await (await press(plan.id, 'POST')).json()).toEqual({ error: 'this plan’s trigger is stamped already' })
    const withdrawn = await prepPlan()
    await send(`/api/cards/${withdrawn.id}/withdrawal`, 'POST')
    expect(await (await press(withdrawn.id, 'POST')).json()).toEqual({ error: 'this plan is no longer open' })
  })

  it('cannot be sent in a patch, nor the lock taken off in one — and a moved link keeps it (M1)', async () => {
    const plan = await prepPlan()
    expect((await send(`/api/cards/${plan.id}`, 'PATCH', { triggered_at: NOW.toISOString() })).status).toBe(400)
    expect((await send(`/api/cards/${plan.id}`, 'PATCH', { trigger_required: null })).status).toBe(400)
    expect((await send(`/api/cards/${plan.id}`, 'PATCH', { analysis_card_id: null })).status).toBe(200)
    expect(getCard(temp.db, plan.id)).toMatchObject({ analysis_card_id: null, trigger_required: 1, triggered_at: null })
  })
})

describe('the undo', () => {
  it('takes the stamp back while no request was sent — and refuses once one was', async () => {
    const plan = await prepPlan()
    await press(plan.id, 'POST')
    expect((await press(plan.id, 'DELETE')).status).toBe(200)
    expect(getCard(temp.db, plan.id)?.triggered_at).toBeNull()
    await press(plan.id, 'POST')
    insertExecutorOrder(temp.db, {
      id: 'h4mr4h01', account_id: accountId, plan_card_id: plan.id, login: 53_238_766, status: 'SENT', refusal: null, retcode: null, risk_minor: 5_200,
      expires_broker: `${DAY}T11:00:00`, order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null, last_ack_n: 0,
      created_at: NOW.toISOString(), updated_at: NOW.toISOString(),
    })
    expect(await (await press(plan.id, 'DELETE')).json()).toEqual({ error: 'an order was sent for this plan — its trigger stays' })
    expect(getCard(temp.db, plan.id)?.triggered_at).toBe(NOW.toISOString())
  })
})
