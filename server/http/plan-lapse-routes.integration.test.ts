import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { createAccount } from '../repository/accounts.ts'
import { addSimPlayer } from '../repository/sim-players.ts'
import { createCard } from '../repository/cards.ts'
import { withdrawPlan } from '../repository/plan-closures.ts'
import { handHoldsOf } from '../repository/plan-hand-holds.ts'
import { INSTANT, makeAccount, makeCardOfKind, testId } from '../test-support/fixtures.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createEditHolds, HOLD_MS } from '../plan-lapse/holds.ts'
import { toErrorResponse } from './error-response.ts'
import { planLapseRoutes } from './plan-lapse-routes.ts'

/**
 * **The holds' routes** (UX-11A2, D-1037): his screen's ping holds a plan in memory; «دستی گذاشتم» holds an open plan
 * holding no ticket, «برداشتن» releases it — each refusal the server's sentence. The account a hold is written under is
 * its card's, never the caller's (data-integrity-reviewer's M4 on 0078); the mechanical player's plan is never his to hold
 * (SIM-4, the reviewer's m2 on the holds). Red-proofed against this file alone: the open plan's check taken out of
 * `holdPlanByHand`; the twin's refusal taken out of `holdByHand`.
 */
let temp: TempDb
let accountId: string
let now: number
beforeEach(() => {
  temp = makeTempDb()
  defineForEveryNewAccount(temp.db)
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-Demo' })).id
  now = 0
})
afterEach(() => { temp.cleanup() })

const holds = () => createEditHolds(() => now)
// The app's own refusal mapping (`app.ts`'s `onError`): a write the repository refuses is a 400 with its sentence.
const app = (store = holds()) => new Hono().route('/api/plan-lapse', planLapseRoutes({ db: temp.db, holds: store, now: () => new Date('2026-11-19T09:00:00.000Z') }))
  .onError((error, c) => { const answer = toErrorResponse(error); return c.json(answer.body, answer.status) })
const plan = (over: Record<string, unknown> = {}) => createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, {
  day: '2026-11-19', occurred_at: '2026-11-19T11:30:00+03:30', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, volume_lots_hundredths: 10, stop_price_scaled: null, target_price_scaled: null, ...over,
}), { by: 'owner' })

describe('his screen’s ping', () => {
  it('holds the plan — answered with nothing (its window is `holds.test.ts`’s)', async () => {
    const store = holds()
    for (now = 5_000; now <= HOLD_MS + 5_000; now += 5_000) store.held('11111111-1111-4111-8111-000000000001') // past the start's window
    expect(store.held('11111111-1111-4111-8111-000000000001')).toBe(false)
    const response = await app(store).request('/api/plan-lapse/11111111-1111-4111-8111-000000000001/hold', { method: 'POST' })
    expect(response.status).toBe(204)
    expect(store.held('11111111-1111-4111-8111-000000000001')).toBe(true)
  })
})

describe('«دستی گذاشتم» and «برداشتن»', () => {
  it('holds an open plan under its own account, and releases it', async () => {
    const open = plan()
    expect((await app().request(`/api/plan-lapse/${open.id}/hand-hold`, { method: 'POST' })).status).toBe(200)
    expect(handHoldsOf(temp.db, [open.id]).get(open.id)).toMatchObject({ account_id: accountId, held_at: '2026-11-19T09:00:00.000Z', released_at: null })
    expect((await app().request(`/api/plan-lapse/${open.id}/hand-hold`, { method: 'DELETE' })).status).toBe(200)
    expect(handHoldsOf(temp.db, [open.id]).get(open.id)?.released_at).toBe('2026-11-19T09:00:00.000Z')
    // Released twice is no release: the server says so.
    expect((await app().request(`/api/plan-lapse/${open.id}/hand-hold`, { method: 'DELETE' })).status).toBe(409)
  })

  it('refuses a plan no longer open, one holding its MetaTrader ticket, and one not in the journal', async () => {
    const withdrawn = plan()
    withdrawPlan(temp.db, withdrawn.id, { id: testId('closure'), at: '2026-11-19T12:00:00+03:30' }, { by: 'owner' })
    const refused = await app().request(`/api/plan-lapse/${withdrawn.id}/hand-hold`, { method: 'POST' })
    expect(refused.status).toBe(409)
    expect(await refused.json()).toEqual({ error: 'this plan is no longer open' })
    const ticketed = plan({ mt5_ticket: 'ORDER:356967001' })
    expect((await app().request(`/api/plan-lapse/${ticketed.id}/hand-hold`, { method: 'POST' })).status).toBe(409)
    expect((await app().request('/api/plan-lapse/11111111-1111-4111-8111-000000000009/hand-hold', { method: 'POST' })).status).toBe(404)
    expect(handHoldsOf(temp.db, [withdrawn.id, ticketed.id]).size).toBe(0)
  })

  it('refuses the mechanical player’s plan, both ways — it is never his (SIM-4)', async () => {
    const twin = createAccount(temp.db, makeAccount({ name: 'Mechanical · Sim', account_type: 'SIM', mt5_account_number: 10_500_001 })).id
    addSimPlayer(temp.db, 'SIM', { account_id: twin, of_account_id: accountId, is_on: true, switched_at: INSTANT, created_at: INSTANT })
    const played = createCard(temp.db, makeCardOfKind(twin, CARD_KINDS.PLAN, {
      day: '2026-11-19', occurred_at: '2026-11-19T11:30:00+03:30', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, volume_lots_hundredths: 10, stop_price_scaled: null, target_price_scaled: null,
    }), { by: 'system' })
    const held = await app().request(`/api/plan-lapse/${played.id}/hand-hold`, { method: 'POST' })
    expect(held.status).toBe(400)
    expect(((await held.json()) as { error: string }).error).toContain('mechanical')
    expect((await app().request(`/api/plan-lapse/${played.id}/hand-hold`, { method: 'DELETE' })).status).toBe(400)
    expect(handHoldsOf(temp.db, [played.id]).size).toBe(0)
  })
})
