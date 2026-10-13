import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createApp } from './app.ts'
import { getCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * The link from a trade to its plan, at the HTTP edge: what a refusal looks like to the person who
 * caused it, that a patch cannot carry the link at all, and the open-plans route.
 *
 * The rules themselves are proven in `server/repository/plan-link.integration.test.ts`. What this
 * file adds is D-025's half — a refusal the app makes on purpose must arrive as a 400 with the
 * sentence that explains it, not as a 500 that makes the app look broken.
 */

let temp: TempDb
let app: ReturnType<typeof createApp>
let idCounter: number

const AT = '2026-09-09T23:30:00+03:30'

beforeEach(() => {
  temp = makeTempDb()
  idCounter = 0
  app = createApp({
    db: temp.db,
    mediaRoot: temp.mediaRoot,
    dataRoot: temp.dataRoot,
    backupsRoot: temp.backupsRoot,
    now: () => new Date(AT),
    newId: () => `00000000-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`,
  })
})

afterEach(() => {
  temp.cleanup()
})

const send = (method: 'POST' | 'PATCH', path: string, body: unknown) =>
  app.request(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

async function created(path: string, body: unknown): Promise<{ id: string; from_plan_card_id?: string | null }> {
  const response = await send('POST', path, body)
  expect(response.status).toBe(201)
  return (await response.json()) as { id: string; from_plan_card_id?: string | null }
}

async function anAccount(): Promise<string> {
  const account = await created('/api/accounts', {
    name: 'Prop challenge',
    account_type: 'PROP',
    broker: 'FTMO',
    opened_on: '2026-09-01',
    initial_balance_minor: 1_000_000,
  })
  return account.id
}

/**
 * **A plan that is open has a position** (11d): the strip lists what he has working, and a plan that is
 * only words has nothing working. A direction is the smallest position there is (D-101), and it needs no
 * symbol, because a direction is not a scaled price (D-088).
 */
const A_POSITION = { direction: 'SHORT' } as const

const openPlanIds = async (accountId: string): Promise<string[]> => {
  const response = await app.request(`/api/accounts/${accountId}/open-plans`)
  expect(response.status).toBe(200)
  return ((await response.json()) as { id: string }[]).map((card) => card.id)
}

describe('POST /api/cards with a link', () => {
  it('records a trade from a plan, and the plan leaves the open list', async () => {
    const accountId = await anAccount()
    const plan = await created('/api/cards', { account_id: accountId, kind: 'PLAN', body: 'Sell London', timeframe: null, ...A_POSITION })
    expect(await openPlanIds(accountId)).toEqual([plan.id])

    const trade = await created('/api/cards', {
      account_id: accountId,
      kind: 'TRADE',
      body: '',
      timeframe: null,
      from_plan_card_id: plan.id,
    })

    expect(trade.from_plan_card_id).toBe(plan.id)
    expect(await openPlanIds(accountId)).toEqual([])
  })

  /** D-025: refused on purpose, so a 400 carrying the reason — never a 500. */
  it('refuses a trade recorded from a note with a 400 that says why', async () => {
    const accountId = await anAccount()
    const note = await created('/api/cards', { account_id: accountId, kind: 'NOTE', body: 'Quiet session' })

    const response = await send('POST', '/api/cards', {
      account_id: accountId,
      kind: 'TRADE',
      body: '',
      timeframe: null,
      from_plan_card_id: note.id,
    })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      error: `a trade can only be recorded from a plan, and ${note.id} is a note`,
    })
  })

  it('refuses another account’s plan with a 400', async () => {
    const mine = await anAccount()
    const theirs = await anAccount()
    const theirPlan = await created('/api/cards', { account_id: theirs, kind: 'PLAN', body: '', timeframe: null, ...A_POSITION })

    const response = await send('POST', '/api/cards', {
      account_id: mine,
      kind: 'TRADE',
      body: '',
      timeframe: null,
      from_plan_card_id: theirPlan.id,
    })

    expect(response.status).toBe(400)
    expect(await openPlanIds(theirs)).toEqual([theirPlan.id])
  })
})

describe('PATCH /api/cards/:id cannot carry a link', () => {
  /**
   * Write-once at the boundary: `UpdateCardInputSchema` does not declare the column and is strict, so
   * a patch naming it is refused outright rather than half-applied.
   */
  it('refuses a patch that names from_plan_card_id, and the link is unchanged', async () => {
    const accountId = await anAccount()
    const plan = await created('/api/cards', { account_id: accountId, kind: 'PLAN', body: '', timeframe: null, ...A_POSITION })
    const otherPlan = await created('/api/cards', { account_id: accountId, kind: 'PLAN', body: '', timeframe: null, ...A_POSITION })
    const trade = await created('/api/cards', {
      account_id: accountId,
      kind: 'TRADE',
      body: '',
      timeframe: null,
      from_plan_card_id: plan.id,
    })

    const response = await send('PATCH', `/api/cards/${trade.id}`, { from_plan_card_id: otherPlan.id })
    expect(response.status).toBe(400)

    // No GET-one-card route exists, so the row is read where it lives.
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)
    expect(await openPlanIds(accountId)).toEqual([otherPlan.id])
  })
})

/**
 * **The link set once, after the card was written** (5L-B-fix; owner's ruling, 2026-10-11): an automatic `#trade` is
 * written at the entry with no plan, and the plan it came from is then his to name — once. Red first, against this
 * file alone: with no route, every case below was a 404.
 */
describe('POST /api/cards/:id/plan-link', () => {
  const aPlan = (accountId: string) => created('/api/cards', { account_id: accountId, kind: 'PLAN', body: '', timeframe: null, ...A_POSITION })
  const aTrade = (accountId: string) => created('/api/cards', { account_id: accountId, kind: 'TRADE', body: 'Sold the London high.', timeframe: null })
  const link = (tradeId: string, body: unknown) => send('POST', `/api/cards/${tradeId}/plan-link`, body)

  it('sets the link of a trade that has none, touches nothing else, and the plan leaves the open list', async () => {
    const accountId = await anAccount()
    const plan = await aPlan(accountId)
    const trade = await aTrade(accountId)
    const before = getCard(temp.db, trade.id)

    const response = await link(trade.id, { plan_id: plan.id })
    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({ id: trade.id, from_plan_card_id: plan.id })
    expect(getCard(temp.db, trade.id)).toEqual({ ...before, from_plan_card_id: plan.id, updated_at: AT })
    expect(await openPlanIds(accountId)).toEqual([])
  })

  /**
   * **The link carries the plan's setup into a trade that names none** (owner's ruling, 2026-10-13, D-536) — and only
   * that: the case above still holds for a plan with no setup. Red first, against this file alone: with `fillBlanks`
   * not calling `inheritPlanSetup`, the first trade's setup stayed null.
   */
  it('gives the trade the setup its plan names when it names none, and never replaces one he set', async () => {
    const accountId = await anAccount()
    const plan = await created('/api/cards', { account_id: accountId, kind: 'PLAN', body: '', timeframe: null, ...A_POSITION, setup_id: 'SP2L@1.0' })
    const untagged = await aTrade(accountId)
    const before = getCard(temp.db, untagged.id)
    expect((await link(untagged.id, { plan_id: plan.id })).status).toBe(201)
    expect(getCard(temp.db, untagged.id)).toEqual({ ...before, from_plan_card_id: plan.id, setup_id: 'SP2L@1.0', updated_at: AT })

    // "No setup (discretionary)" is his decision; a blank is not. Only the blank is filled.
    const decided = await created('/api/cards', { account_id: accountId, kind: 'TRADE', body: '', timeframe: null, setup_id: 'NONE' })
    expect((await link(decided.id, { plan_id: plan.id })).status).toBe(201)
    expect(getCard(temp.db, decided.id)).toMatchObject({ from_plan_card_id: plan.id, setup_id: 'NONE' })
  })

  it('refuses a second plan with a 400 that says why, and the link is unchanged — once set, it stays', async () => {
    const accountId = await anAccount()
    const plan = await aPlan(accountId)
    const otherPlan = await aPlan(accountId)
    const trade = await aTrade(accountId)
    expect((await link(trade.id, { plan_id: plan.id })).status).toBe(201)

    const response = await link(trade.id, { plan_id: otherPlan.id })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: `the card ${trade.id} is already recorded from ${plan.id}, so it cannot also be from ${otherPlan.id}` })
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)
    expect(await openPlanIds(accountId)).toEqual([otherPlan.id])
  })

  it('refuses a trade recorded from a plan at its creation the same way', async () => {
    const accountId = await anAccount()
    const plan = await aPlan(accountId)
    const otherPlan = await aPlan(accountId)
    const trade = await created('/api/cards', { account_id: accountId, kind: 'TRADE', body: '', timeframe: null, from_plan_card_id: plan.id })

    expect((await link(trade.id, { plan_id: otherPlan.id })).status).toBe(400)
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)
  })

  it('refuses a note as the plan, another account’s plan, and a plan he deleted — each with a 400, linking nothing', async () => {
    const mine = await anAccount()
    const theirs = await anAccount()
    const trade = await aTrade(mine)
    const note = await created('/api/cards', { account_id: mine, kind: 'NOTE', body: 'Quiet session' })
    const theirPlan = await aPlan(theirs)
    const gone = await aPlan(mine)
    deleteCard(temp.db, gone.id, AT)

    for (const planId of [note.id, theirPlan.id, gone.id, '00000000-0000-4000-8000-00000000dead']) {
      expect((await link(trade.id, { plan_id: planId })).status, planId).toBe(400)
    }
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBeNull()
  })

  it('refuses a plan as the card being linked: only a trade is recorded from one', async () => {
    const accountId = await anAccount()
    const plan = await aPlan(accountId)
    const otherPlan = await aPlan(accountId)
    expect((await link(otherPlan.id, { plan_id: plan.id })).status).toBe(400)
    expect(getCard(temp.db, otherPlan.id)?.from_plan_card_id).toBeNull()
  })

  it('refuses a trade he deleted, and one that does not exist: a 201 that linked nothing is the defect', async () => {
    const accountId = await anAccount()
    const plan = await aPlan(accountId)
    const trade = await aTrade(accountId)
    deleteCard(temp.db, trade.id, AT)

    expect((await link(trade.id, { plan_id: plan.id })).status).toBe(400)
    expect((await link('00000000-0000-4000-8000-00000000dead', { plan_id: plan.id })).status).toBe(400)
    expect(await openPlanIds(accountId)).toEqual([plan.id])
  })

  it('refuses a body that is not exactly one plan id', async () => {
    const accountId = await anAccount()
    const plan = await aPlan(accountId)
    const trade = await aTrade(accountId)
    for (const body of [{}, { plan_id: 'not-an-id' }, { plan_id: plan.id, body: 'and an edit' }]) {
      expect((await link(trade.id, body)).status).toBe(400)
    }
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBeNull()
  })
})

describe('GET /api/accounts/:id/plan-proposals', () => {
  it('answers 404 for an account that does not exist, and nothing for one bound to no MetaTrader login', async () => {
    expect((await app.request('/api/accounts/00000000-0000-4000-8000-00000000dead/plan-proposals')).status).toBe(404)
    const response = await app.request(`/api/accounts/${await anAccount()}/plan-proposals`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([])
  })
})

describe('PATCH /api/cards/:id cannot change a kind', () => {
  /** The reviewer's reproduction: this answered 200 and left the trade pointing at a "trade". */
  it('refuses a patch that turns a recorded plan into a trade, and the plan is still open-able', async () => {
    const accountId = await anAccount()
    const plan = await created('/api/cards', { account_id: accountId, kind: 'PLAN', body: '', timeframe: null })
    const trade = await created('/api/cards', {
      account_id: accountId,
      kind: 'TRADE',
      body: '',
      timeframe: null,
      from_plan_card_id: plan.id,
    })

    const response = await send('PATCH', `/api/cards/${plan.id}`, { kind: 'TRADE' })

    expect(response.status).toBe(400)
    expect(getCard(temp.db, plan.id)?.kind).toBe('PLAN')
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)
  })
})

describe('GET /api/accounts/:id/open-plans', () => {
  it('answers 404 for an account that does not exist', async () => {
    const response = await app.request('/api/accounts/00000000-0000-4000-8000-00000000dead/open-plans')
    expect(response.status).toBe(404)
  })

  it('answers an empty list for an account with no plans', async () => {
    expect(await openPlanIds(await anAccount())).toEqual([])
  })
})
