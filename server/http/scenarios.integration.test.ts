import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { ScenarioMember } from '../../shared/schemas/scenario.ts'
import { createCard, getCard, updateCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { listScenarioPositions } from '../repository/scenario-groups.ts'
import { makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **A plan's either/or group, its setup and the analysis it was drawn from — through the real routes** (PLAN-1, 0030).
 *
 * The rule of who joins which group is `scenario-group.test.ts`'s. What this file holds is what only the rows can
 * show: two plans take a group in one write, what has become of each alternative is derived on the read, the group is
 * not a thing a create or a patch can send, and each refusal arrives as a 400 with its sentence.
 *
 * Red-proofs, each a mutation of the code under test run against this file alone, each red: `filled` read without
 * the live filter (a deleted trade still filled its plan); `closed` winning over `filled`; a deleted plan still listed
 * as an alternative; only the first of the two plans written; `scenario_group_id` left in the UPDATE's SET (a patch
 * built by hand moved a plan into another group); the analysis link not judged on a create; not judged on a patch (a
 * plan drawn from a note); re-judged on every edit, touched or not; an analysis of another account accepted.
 */

let temp: TempDb
let app: ReturnType<typeof createApp>
let idCounter: number
let minute: number

beforeEach(() => {
  temp = makeTempDb()
  idCounter = 0
  minute = 0
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot,
    // Each write a minute after the last, so "in the order he wrote them" is an order.
    now: () => new Date(`2026-10-13T10:${String(minute++).padStart(2, '0')}:00+03:30`),
    newId: () => `00000000-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`,
  })
})
afterEach(() => {
  temp.cleanup()
})

const send = (method: 'POST' | 'PATCH' | 'PUT', path: string, body?: unknown) =>
  app.request(path, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })

async function created<T = Card>(path: string, body: unknown): Promise<T> {
  const response = await send('POST', path, body)
  expect(response.status, await response.clone().text()).toBe(201)
  return (await response.json()) as T
}
const anAccount = async (name = 'FeneFX'): Promise<string> =>
  (await created<{ id: string }>('/api/accounts', { name, account_type: 'PROP', broker: 'FeneFX', opened_on: '2026-09-01', initial_balance_minor: 10_000_000 })).id

const SELL = { symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 415_000, stop_price_scaled: 415_600, volume_lots_hundredths: 10 } as const
const BUY = { symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 412_000, stop_price_scaled: 411_500, volume_lots_hundredths: 12 } as const
const aPlan = (accountId: string, more: Record<string, unknown> = {}): Promise<Card> => created('/api/cards', { account_id: accountId, kind: 'PLAN', ...SELL, ...more })

const join = (id: string, alternativeTo: string | null) => send('PUT', `/api/cards/${id}/scenario`, { alternative_to: alternativeTo })
const membersOf = async (accountId: string): Promise<ScenarioMember[]> => (await (await app.request(`/api/accounts/${accountId}/scenarios`)).json()) as ScenarioMember[]
const refusalOf = async (response: Response): Promise<[number, string]> => [response.status, ((await response.json()) as { error: string }).error]

describe('two plans as either/or alternatives', () => {
  it('gives both one group in one write, and lists each with its label, in the order he wrote them', async () => {
    const account = await anAccount()
    const sell = await aPlan(account, { scenario_label: 'Sell high' })
    const buy = await aPlan(account, { ...BUY, scenario_label: 'Buy pullback' })
    expect(await membersOf(account)).toEqual([])

    const response = await join(buy.id, sell.id)
    expect(response.status).toBe(200)

    const group = getCard(temp.db, sell.id)?.scenario_group_id
    expect(group).toMatch(/^00000000-0000-4000-8000-/)
    expect(getCard(temp.db, buy.id)?.scenario_group_id).toBe(group)
    expect(await membersOf(account)).toEqual([
      { id: sell.id, group_id: group, label: 'Sell high', day: sell.day, occurred_at: sell.occurred_at, state: 'open', ticketed: false },
      { id: buy.id, group_id: group, label: 'Buy pullback', day: buy.day, occurred_at: buy.occurred_at, state: 'open', ticketed: false },
    ])
    // Each card was edited, and says when.
    expect(getCard(temp.db, sell.id)?.updated_at).not.toBe(sell.updated_at)
  })

  it('puts a third plan in the group the two already share', async () => {
    const account = await anAccount()
    const [sell, buy, third] = [await aPlan(account), await aPlan(account, BUY), await aPlan(account)]
    await join(buy.id, sell.id)
    expect((await join(third.id, buy.id)).status).toBe(200)

    const groups = new Set((await membersOf(account)).map((member) => member.group_id))
    expect(groups.size).toBe(1)
    expect(await membersOf(account)).toHaveLength(3)
  })

  it('lets one stand alone again, and leaves the other in a group it no longer shares with anyone', async () => {
    const account = await anAccount()
    const [sell, buy] = [await aPlan(account), await aPlan(account, BUY)]
    await join(buy.id, sell.id)

    expect((await join(buy.id, null)).status).toBe(200)
    expect(getCard(temp.db, buy.id)?.scenario_group_id).toBeNull()
    expect((await membersOf(account)).map((member) => member.id)).toEqual([sell.id])
  })

  it('never mixes two accounts: each account’s groups are its own', async () => {
    const [mine, theirs] = [await anAccount(), await anAccount('Alpari')]
    const [sell, buy] = [await aPlan(mine), await aPlan(mine, BUY)]
    const other = await aPlan(theirs)
    await join(buy.id, sell.id)

    expect(await refusalOf(await join(other.id, sell.id))).toEqual([400, `the plan ${sell.id} belongs to a different account`])
    expect(await membersOf(theirs)).toEqual([])
    expect(await membersOf(mine)).toHaveLength(2)
  })
})

describe('what has become of each alternative — derived on the read, never stored', () => {
  async function pair(): Promise<{ account: string; sell: Card; buy: Card }> {
    const account = await anAccount()
    const [sell, buy] = [await aPlan(account), await aPlan(account, BUY)]
    await join(buy.id, sell.id)
    return { account, sell, buy }
  }
  const statesOf = async (account: string): Promise<string[]> => (await membersOf(account)).map((member) => member.state)

  it('is filled once a trade is recorded from it, and open again when that trade is deleted', async () => {
    const { account, sell } = await pair()
    const trade = await created('/api/cards', { account_id: account, kind: 'TRADE', ...SELL, from_plan_card_id: sell.id })
    expect(await statesOf(account)).toEqual(['filled', 'open'])

    deleteCard(temp.db, trade.id, '2026-10-13T12:00:00+03:30')
    expect(await statesOf(account)).toEqual(['open', 'open'])
  })

  it('is closed once he withdraws it — and filled, not closed, when both are true', async () => {
    const { account, sell, buy } = await pair()
    expect((await send('POST', `/api/cards/${buy.id}/withdrawal`)).status).toBe(201)
    expect(await statesOf(account)).toEqual(['open', 'closed'])

    // A recorded trade and a closure on one plan: no route makes the pair, so the closure is written raw. An order
    // that filled is not a plan he walked away from, and the read says one thing.
    await created('/api/cards', { account_id: account, kind: 'TRADE', ...SELL, from_plan_card_id: sell.id })
    temp.db.prepare("INSERT INTO plan_closures (id, card_id, source, closed_at, created_at) VALUES (?, ?, 'WITHDRAWN', ?, ?)").run('00000000-0000-4000-8000-0000000000aa', sell.id, sell.occurred_at, sell.occurred_at)
    expect(await statesOf(account)).toEqual(['filled', 'closed'])
  })

  it('says which alternative holds a MetaTrader ticket — the pending order that may still be there', async () => {
    const account = await anAccount()
    const [sell, buy] = [await aPlan(account, { plan_source: 'PENDING_ORDER', mt5_ticket: 'ORDER:385836186' }), await aPlan(account, BUY)]
    await join(buy.id, sell.id)
    expect((await membersOf(account)).map((member) => member.ticketed)).toEqual([true, false])
  })

  it('drops an alternative he deleted from the list', async () => {
    const { account, sell, buy } = await pair()
    deleteCard(temp.db, buy.id, '2026-10-13T12:00:00+03:30')
    expect((await membersOf(account)).map((member) => member.id)).toEqual([sell.id])
  })
})

/**
 * **What the live guard is handed for R20: each group's plans as position numbers, by ticket alone** (PLAN-1, D-388).
 *
 * Red-proofs, each a mutation of `listScenarioPositions` run against this file alone, each red: the plan's own ticket
 * not read; the recorded trade's position not read; a deleted trade's position still read; a deleted plan still read;
 * a group in which one plan leads to a position handed over; another account's plans handed over.
 */
describe('the positions each alternative leads to', () => {
  const positionsOf = (accountId: string) => listScenarioPositions(temp.db, accountId).map((group) => group.plans.map((numbers) => [...numbers].sort()))

  async function pair(more: { sell?: Record<string, unknown>; buy?: Record<string, unknown> } = {}) {
    const account = await anAccount()
    const [sell, buy] = [await aPlan(account, more.sell), await aPlan(account, { ...BUY, ...more.buy })]
    await join(buy.id, sell.id)
    return { account, sell, buy }
  }
  /** A trade recorded from a plan, with the position its opening deal opened — written as the day sync writes it. */
  const recordedFrom = (accountId: string, plan: Card, position: number): Card =>
    createCard(temp.db, makeTradeCard(accountId, { from_plan_card_id: plan.id, mt5_ticket: `DEAL:${String(position + 1)}`, mt5_position_ticket: `POSITION:${String(position)}`, deleted_at: null }), { by: 'owner' })

  it('is nothing for a group whose plans lead to no position, or of which only one does', async () => {
    const { account, sell } = await pair()
    expect(positionsOf(account)).toEqual([])
    recordedFrom(account, sell, 386_000_101)
    expect(positionsOf(account)).toEqual([])
  })

  it('reads a plan’s own order as the position that order opens, and a recorded trade’s position', async () => {
    const { account, buy } = await pair({ sell: { plan_source: 'PENDING_ORDER', mt5_ticket: 'ORDER:386000101' } })
    recordedFrom(account, buy, 386_000_102)
    expect(positionsOf(account)).toEqual([[[386_000_101], [386_000_102]]])
  })

  it('holds a plan’s ticket and its trade’s position together, once when they are the same number', async () => {
    const { account, sell, buy } = await pair({ sell: { plan_source: 'PENDING_ORDER', mt5_ticket: 'ORDER:386000101' }, buy: { plan_source: 'OPEN_POSITION', mt5_ticket: 'POSITION:386000102' } })
    recordedFrom(account, sell, 386_000_101)
    recordedFrom(account, buy, 386_000_103)
    expect(positionsOf(account)).toEqual([[[386_000_101], [386_000_102, 386_000_103]]])
  })

  it('forgets a trade he deleted', async () => {
    const { account, sell, buy } = await pair()
    const first = recordedFrom(account, sell, 386_000_101)
    recordedFrom(account, buy, 386_000_102)
    expect(positionsOf(account)).toEqual([[[386_000_101], [386_000_102]]])

    deleteCard(temp.db, first.id, '2026-10-13T12:00:00+03:30')
    expect(positionsOf(account)).toEqual([])
  })

  it('forgets a plan he deleted, though the trade recorded from it is still there', async () => {
    const { account, buy } = await pair({ sell: { plan_source: 'PENDING_ORDER', mt5_ticket: 'ORDER:386000101' } })
    recordedFrom(account, buy, 386_000_102)
    expect(positionsOf(account)).toEqual([[[386_000_101], [386_000_102]]])

    deleteCard(temp.db, buy.id, '2026-10-13T12:00:00+03:30')
    expect(positionsOf(account)).toEqual([])
  })

  /**
   * Both ways a plan leads to a position are in this journal — a ticket on the plan itself, and a trade recorded from
   * the other — so an account filter missing from EITHER half of the query hands the other account something.
   */
  it('hands over one account’s groups only, and no figure of any card', async () => {
    const { account, sell, buy } = await pair({ sell: { plan_source: 'PENDING_ORDER', mt5_ticket: 'ORDER:386000101' }, buy: { plan_source: 'PENDING_ORDER', mt5_ticket: 'ORDER:386000102' } })
    recordedFrom(account, sell, 386_000_111)
    recordedFrom(account, buy, 386_000_112)
    const other = await anAccount('Alpari')
    expect(positionsOf(other)).toEqual([])
    // Tickets and nothing else: the shape itself holds no price, size or money (D-388).
    expect(listScenarioPositions(temp.db, account)).toEqual([{ group_id: getCard(temp.db, sell.id)?.scenario_group_id, plans: [[386_000_101, 386_000_111], [386_000_102, 386_000_112]] }])
  })
})

describe('what the scenario route refuses, as a 400 with its sentence', () => {
  it('refuses a card that is not a plan, a plan as its own alternative, and an alternative that does not exist', async () => {
    const account = await anAccount()
    const sell = await aPlan(account)
    const note = await created('/api/cards', { account_id: account, kind: 'NOTE', body: 'A thought.' })
    const gone = '00000000-0000-4000-8000-00000000dead'

    expect(await refusalOf(await join(note.id, sell.id))).toEqual([400, 'only a plan can be an alternative to another plan'])
    expect(await refusalOf(await join(sell.id, note.id))).toEqual([400, `${note.id} is not a plan, and only a plan can be an alternative`])
    expect(await refusalOf(await join(sell.id, sell.id))).toEqual([400, 'a plan cannot be an alternative to itself'])
    expect(await refusalOf(await join(sell.id, gone))).toEqual([400, `the plan this one is an alternative to (${gone}) does not exist`])
    expect((await join(gone, sell.id)).status).toBe(404)
    expect(getCard(temp.db, sell.id)?.scenario_group_id).toBeNull()
  })

  it('refuses a plan he deleted as an alternative', async () => {
    const account = await anAccount()
    const [sell, buy] = [await aPlan(account), await aPlan(account, BUY)]
    deleteCard(temp.db, sell.id, '2026-10-13T12:00:00+03:30')
    expect(await refusalOf(await join(buy.id, sell.id))).toEqual([400, `the plan this one is an alternative to (${sell.id}) does not exist`])
  })

  it('takes the group from no create and no patch: only this route writes it', async () => {
    const account = await anAccount()
    const [sell, buy] = [await aPlan(account), await aPlan(account, BUY)]
    await join(buy.id, sell.id)
    const group = getCard(temp.db, sell.id)?.scenario_group_id
    const forged = '5c3e0000-0000-4000-8000-000000000009'

    expect((await send('POST', '/api/cards', { account_id: account, kind: 'PLAN', ...SELL, scenario_group_id: forged })).status).toBe(400)
    expect((await send('PATCH', `/api/cards/${sell.id}`, { scenario_group_id: forged })).status).toBe(400)
    // And an ordinary edit of the plan leaves its group where it was.
    expect((await send('PATCH', `/api/cards/${sell.id}`, { body: 'Sell the high.', scenario_label: 'Sell high' })).status).toBe(200)
    expect(getCard(temp.db, sell.id)).toMatchObject({ scenario_group_id: group, scenario_label: 'Sell high', body: 'Sell the high.' })

    // Built by hand, past the request schema: the repository's own list is what holds (D-087).
    const byHand = { body: 'edited', scenario_group_id: forged } as Parameters<typeof updateCard>[2]
    expect(updateCard(temp.db, sell.id, byHand, '2026-10-13T13:00:00+03:30', { by: 'owner' })).toMatchObject({ body: 'edited', scenario_group_id: group })
    expect(getCard(temp.db, sell.id)?.scenario_group_id).toBe(group)
  })
})

describe('a plan’s setup, and the analysis it was drawn from', () => {
  it('saves a plan with a setup and an analysis, and lets a patch change or clear either', async () => {
    const account = await anAccount()
    const read = await created('/api/cards', { account_id: account, kind: 'ANALYSIS', body: 'Gold under the Asia high.' })
    const plan = await aPlan(account, { setup_id: 'SP2L@1.0', analysis_card_id: read.id })
    expect(getCard(temp.db, plan.id)).toMatchObject({ setup_id: 'SP2L@1.0', analysis_card_id: read.id })

    expect((await send('PATCH', `/api/cards/${plan.id}`, { setup_id: 'NONE', analysis_card_id: null })).status).toBe(200)
    expect(getCard(temp.db, plan.id)).toMatchObject({ setup_id: 'NONE', analysis_card_id: null })
  })

  it('refuses a setup the list does not hold, as it does on a trade', async () => {
    const account = await anAccount()
    const response = await send('POST', '/api/cards', { account_id: account, kind: 'PLAN', ...SELL, setup_id: 'SP2L@9.9' })
    expect(response.status).toBe(400)
  })

  it('refuses a plan drawn from a card that is not an analysis, from another account’s, and from one he deleted — on create and on patch', async () => {
    const [mine, theirs] = [await anAccount(), await anAccount('Alpari')]
    const note = await created('/api/cards', { account_id: mine, kind: 'NOTE', body: 'A thought.' })
    const foreign = await created('/api/cards', { account_id: theirs, kind: 'ANALYSIS', body: 'Theirs.' })
    const deleted = await created('/api/cards', { account_id: mine, kind: 'ANALYSIS', body: 'Deleted.' })
    deleteCard(temp.db, deleted.id, '2026-10-13T12:00:00+03:30')
    const plan = await aPlan(mine)

    const cases: [string, string][] = [
      [note.id, `a plan can only be drawn from an analysis, and ${note.id} is a note`],
      [foreign.id, `the analysis ${foreign.id} belongs to a different account`],
      [deleted.id, `the analysis this plan was drawn from (${deleted.id}) does not exist`],
    ]
    for (const [id, sentence] of cases) {
      expect(await refusalOf(await send('POST', '/api/cards', { account_id: mine, kind: 'PLAN', ...SELL, analysis_card_id: id }))).toEqual([400, sentence])
      expect(await refusalOf(await send('PATCH', `/api/cards/${plan.id}`, { analysis_card_id: id }))).toEqual([400, sentence])
    }
    expect(getCard(temp.db, plan.id)?.analysis_card_id).toBeNull()
  })

  it('does not re-judge an analysis link an edit did not touch: a plan whose analysis he deleted can still be edited', async () => {
    const account = await anAccount()
    const read = await created('/api/cards', { account_id: account, kind: 'ANALYSIS', body: 'Gold under the Asia high.' })
    const plan = await aPlan(account, { analysis_card_id: read.id })
    deleteCard(temp.db, read.id, '2026-10-13T12:00:00+03:30')

    expect((await send('PATCH', `/api/cards/${plan.id}`, { body: 'Still valid.' })).status).toBe(200)
    expect(getCard(temp.db, plan.id)).toMatchObject({ body: 'Still valid.', analysis_card_id: read.id })
  })
})
