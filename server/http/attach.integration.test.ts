import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { setMovedTo } from '../repository/card-feed-place.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { createCard, getCard, listAllCards } from '../repository/cards.ts'
import { deleteCard, restoreCard } from '../repository/deleted-cards.ts'
import { makeResultCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **One card drawn under an older one, through the route his drag and his «…» call** (LIVE-1 AMENDMENT A) — upward only,
 * and the drop writes exactly what the pair means and nothing else: the whole rows of both cards are compared before
 * and after. Red-proofs, each against this file alone: the route's refusal skipped (the downward case's rows red); the
 * plan link written to the parent as well (the narrative case red); a detach clearing a trade's plan (its case red). The undo's
 * and the places' (D-1180): the undo asked the direction; asked nothing; taken while the card hangs under another; the day not read.
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
let ids: number
let clock: Date

const DAY = '2026-11-02'

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  clock = new Date('2026-11-02T10:00:00+03:30')
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot,
    now: () => clock,
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
  })
})

afterEach(() => { temp.cleanup() })

const send = (method: string, url: string, body?: unknown) =>
  app.request(url, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })

async function account(): Promise<string> {
  const response = await send('POST', '/api/accounts', { name: 'Alpari-25K', account_type: 'PROP', broker: 'Alpari', opened_on: '2026-10-01', initial_balance_minor: 2_500_000 })
  return ((await response.json()) as { id: string }).id
}

async function card(accountId: string, kind: string, time: string, more: Record<string, unknown> = {}): Promise<Card> {
  const response = await send('POST', '/api/cards', { account_id: accountId, kind, day: DAY, occurred_at: `${DAY}T${time}:00+03:30`, ...more })
  expect(response.status, await response.clone().text()).toBe(201)
  return (await response.json()) as Card
}

const attach = (childId: string, parentId: string) => send('PUT', `/api/cards/${childId}/attachment`, { parent_id: parentId })
/** The fifteen seconds' undo of a detach, as the strip sends it. */
const undo = (childId: string, parentId: string) => send('PUT', `/api/cards/${childId}/attachment`, { parent_id: parentId, undo: true })
const detach = async (childId: string): Promise<void> => { expect((await send('DELETE', `/api/cards/${childId}/attachment`)).status).toBe(200) }
const edit = async (cardId: string, patch: Record<string, unknown>): Promise<void> => { expect((await send('PATCH', `/api/cards/${cardId}`, patch)).status).toBe(200) }
const rows = (): Record<string, Card> => Object.fromEntries(listAllCards(temp.db).map((one) => [one.id, one]))
/** What changed on each card between two reads — `updated_at` left out: it moves with any edit, and says nothing of which. */
function changed(before: Record<string, Card>, after: Record<string, Card>): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {}
  for (const [id, now] of Object.entries(after)) {
    const was: Record<string, unknown> = before[id] ?? {}
    const diff = Object.fromEntries(Object.entries(now).filter(([column, value]) => column !== 'updated_at' && JSON.stringify(value) !== JSON.stringify(was[column])))
    if (Object.keys(diff).length > 0) out[id] = diff
  }
  return out
}

describe('upward only (A 2)', () => {
  it('draws a card under an older one, and refuses it under a newer one — writing nothing', async () => {
    const accountId = await account()
    const older = await card(accountId, 'NOTE', '10:00', { body: 'Asia range.' })
    const newer = await card(accountId, 'NOTE', '11:00', { body: 'Swept.' })

    const before = rows()
    const refused = await attach(older.id, newer.id)
    expect(refused.status).toBe(409)
    expect(await refused.json()).toMatchObject({ refusal: 'NOT_ABOVE' })
    expect(changed(before, rows())).toEqual({})

    expect((await attach(newer.id, older.id)).status).toBe(200)
    expect(changed(before, rows())).toEqual({ [newer.id]: { attached_to_card_id: older.id } })
  })

  it('refuses a loop, a #live, and a card that is not there', async () => {
    const accountId = await account()
    const a = await card(accountId, 'NOTE', '10:00')
    const b = await card(accountId, 'NOTE', '10:10')
    expect((await attach(b.id, a.id)).status).toBe(200)
    // a is above b and b is under a: drawing a under b would be a loop. a is older, so it is refused as downward first.
    expect(await (await attach(a.id, b.id)).json()).toMatchObject({ refusal: 'NOT_ABOVE' })
    expect((await attach('00000000-0000-4000-8000-0000000000aa', a.id)).status).toBe(404)
  })
})

describe('one gesture, one meaning (A 5a): the pair sets exactly its column', () => {
  it('a plan dropped on its analysis: the plan’s analysis — by him, a line of its history — and the plan drawn under it', async () => {
    const accountId = await account()
    const analysis = await card(accountId, 'ANALYSIS', '10:00', { body: 'Gold at the Asia high.' })
    // Saved two hours on: past BRK-1's ninety minutes, so the journal linked nothing — the drop is what links it.
    clock = new Date('2026-11-02T12:00:00+03:30')
    const plan = await card(accountId, 'PLAN', '12:00', { body: 'Sell the sweep.' })
    expect(plan.analysis_card_id).toBeNull()
    const before = rows()

    expect((await attach(plan.id, analysis.id)).status).toBe(200)

    expect(changed(before, rows())).toEqual({ [plan.id]: { analysis_card_id: analysis.id, attached_to_card_id: analysis.id } })
    const last = listRevisions(temp.db, plan.id)[0]
    expect([last?.actor, last?.changes]).toEqual(['owner', [{ field: 'analysis_card_id', from: null, to: analysis.id }]])
  })

  it('a plan the journal already linked to that analysis (BRK-1’s ninety minutes) is only drawn under it — nothing to set', async () => {
    const accountId = await account()
    const analysis = await card(accountId, 'ANALYSIS', '10:00')
    const plan = await card(accountId, 'PLAN', '10:30')
    expect(plan.analysis_card_id).toBe(analysis.id)
    const before = rows()
    const revisions = listRevisions(temp.db, plan.id).length

    expect((await attach(plan.id, analysis.id)).status).toBe(200)
    expect(changed(before, rows())).toEqual({ [plan.id]: { attached_to_card_id: analysis.id } })
    expect(listRevisions(temp.db, plan.id)).toHaveLength(revisions)
  })

  it('a note dropped on a trade: narrative — only where it is drawn', async () => {
    const accountId = await account()
    const trade = await card(accountId, 'TRADE', '10:00')
    const note = await card(accountId, 'NOTE', '10:05', { body: 'Patience.' })
    const before = rows()
    expect((await attach(note.id, trade.id)).status).toBe(200)
    expect(changed(before, rows())).toEqual({ [note.id]: { attached_to_card_id: trade.id } })
  })

  it('a result is never tied to a trade by a drag — the sync’s link — and is taken only under the trade it already settles', async () => {
    const accountId = await account()
    const trade = await card(accountId, 'TRADE', '10:00')
    const loose = createCard(temp.db, makeResultCard(accountId, { day: DAY, occurred_at: `${DAY}T11:00:00+03:30`, sort_index: 5 }), { by: 'sync' })
    const settling = createCard(temp.db, makeResultCard(accountId, { day: DAY, occurred_at: `${DAY}T11:30:00+03:30`, sort_index: 6, settles_card_id: trade.id }), { by: 'sync' })
    const before = rows()
    expect(await (await attach(loose.id, trade.id)).json()).toMatchObject({ refusal: 'LINK_NOT_HIS' })
    expect(changed(before, rows())).toEqual({})
    expect((await attach(settling.id, trade.id)).status).toBe(200)
    expect(changed(before, rows())).toEqual({ [settling.id]: { attached_to_card_id: trade.id } })
  })

  it('a trade already answering another plan is refused; one answering none takes this plan — and a detach never takes it back', async () => {
    const accountId = await account()
    const other = await card(accountId, 'PLAN', '09:00', { body: 'Buy the dip.' })
    const plan = await card(accountId, 'PLAN', '09:30', { body: 'Sell the sweep.' })
    const recorded = await card(accountId, 'TRADE', '10:00', { from_plan_card_id: other.id })
    const typed = await card(accountId, 'TRADE', '10:10')

    expect(await (await attach(recorded.id, plan.id)).json()).toMatchObject({ refusal: 'LINK_ELSEWHERE' })
    const before = rows()
    expect((await attach(typed.id, plan.id)).status).toBe(200)
    expect(changed(before, rows())[typed.id]).toMatchObject({ from_plan_card_id: plan.id, attached_to_card_id: plan.id })

    const detached = await send('DELETE', `/api/cards/${typed.id}/attachment`)
    expect(await detached.json()).toMatchObject({ parent_id: plan.id })
    expect(getCard(temp.db, typed.id)).toMatchObject({ attached_to_card_id: null, from_plan_card_id: plan.id })
  })

  it('a detach clears a plan’s analysis it set, and the fifteen seconds’ undo puts both back', async () => {
    const accountId = await account()
    const analysis = await card(accountId, 'ANALYSIS', '10:00')
    clock = new Date('2026-11-02T12:00:00+03:30')
    const plan = await card(accountId, 'PLAN', '12:00')
    expect((await attach(plan.id, analysis.id)).status).toBe(200)

    expect((await send('DELETE', `/api/cards/${plan.id}/attachment`)).status).toBe(200)
    expect(getCard(temp.db, plan.id)).toMatchObject({ attached_to_card_id: null, analysis_card_id: null })

    expect((await attach(plan.id, analysis.id)).status).toBe(200) // the undo is the same drop
    expect(getCard(temp.db, plan.id)).toMatchObject({ attached_to_card_id: analysis.id, analysis_card_id: analysis.id })
  })
})

describe('older in the list — a card he moved (FEED-MOVE-1, D-1180)', () => {
  it('an analysis he put before two older plans takes one, sets its «from the analysis», and no longer goes under them', async () => {
    const accountId = await account()
    const plan = await card(accountId, 'PLAN', '13:16')
    const analysis = await card(accountId, 'ANALYSIS', '13:20')
    expect(await (await attach(plan.id, analysis.id)).json()).toMatchObject({ refusal: 'NOT_ABOVE' })
    setMovedTo(temp.db, analysis.id, { at: `${DAY}T09:46:00.000Z`, index: plan.sort_index - 0.5 })
    const before = rows()
    expect(await (await attach(analysis.id, plan.id)).json()).toMatchObject({ refusal: 'NOT_ABOVE' })
    expect(changed(before, rows())).toEqual({})
    expect((await attach(plan.id, analysis.id)).status).toBe(200)
    expect(changed(before, rows())).toEqual({ [plan.id]: { attached_to_card_id: analysis.id, analysis_card_id: analysis.id } })
  })

  it('a card that hangs under one he moved later is later with it: nothing written between goes under it', async () => {
    const accountId = await account()
    const root = await card(accountId, 'NOTE', '13:00')
    const under = await card(accountId, 'NOTE', '13:05')
    const between = await card(accountId, 'NOTE', '13:20')
    expect((await attach(under.id, root.id)).status).toBe(200)
    setMovedTo(temp.db, root.id, { at: `${DAY}T11:30:00.000Z`, index: 9.5 }) // 15:00
    expect(await (await attach(between.id, under.id)).json()).toMatchObject({ refusal: 'NOT_ABOVE' })
  })
})

describe('the fifteen seconds after a detach put back what it took out (D-1180)', () => {
  async function pair(): Promise<{ accountId: string; parent: Card; child: Card }> {
    const accountId = await account()
    const parent = await card(accountId, 'NOTE', '14:00')
    const child = await card(accountId, 'NOTE', '14:02')
    expect((await attach(child.id, parent.id)).status).toBe(200)
    return { accountId, parent, child }
  }

  // His own day, 2026-11-30: N-P8GMW (14:02) hung under N-K382R, whose time he had changed to 14:21 — «بازگردانی» refused it.
  it('under a parent he re-timed past it, and under one he moved past it', async () => {
    const { parent, child } = await pair()
    for (const act of [() => edit(parent.id, { occurred_at: `${DAY}T14:21:00+03:30` }), () => Promise.resolve(setMovedTo(temp.db, parent.id, { at: `${DAY}T12:00:00.000Z`, index: 9.5 }))]) {
      await act()
      const before = rows()
      await detach(child.id)
      expect(await (await attach(child.id, parent.id)).json(), 'a drop is still asked the direction').toMatchObject({ refusal: 'NOT_ABOVE' })
      expect((await undo(child.id, parent.id)).status).toBe(200)
      expect(changed(before, rows()), 'as it was, whole').toEqual({})
    }
  })

  it('of a plan’s analysis: its link with it — or, when the plan names another by then, the nesting alone', async () => {
    const accountId = await account()
    const plan = await card(accountId, 'PLAN', '10:00')
    const [first, second] = [await card(accountId, 'ANALYSIS', '10:10'), await card(accountId, 'ANALYSIS', '10:20')]
    for (const analysis of [first, second]) expect((await attach(analysis.id, plan.id)).status).toBe(200)
    for (const analysis of [second, first]) { // the plan is from the second; then, its link put back, it still is
      const before = rows()
      await detach(analysis.id)
      expect((await undo(analysis.id, plan.id)).status).toBe(200)
      expect(changed(before, rows()), 'as it was, whole').toEqual({})
    }
    expect(getCard(temp.db, plan.id)?.analysis_card_id).toBe(second.id)
  })

  it('is refused for everything else a drop is, writing nothing', async () => {
    const { accountId, parent, child } = await pair()
    await detach(child.id)
    const before = rows()
    const same = (): void => { expect(changed(before, rows())).toEqual({}) }

    deleteCard(temp.db, parent.id, '2026-11-02T15:00:00+03:30')
    expect((await undo(child.id, parent.id)).status, 'in the bin').toBe(404)
    restoreCard(temp.db, parent.id)
    same()

    expect((await attach(parent.id, child.id)).status, 'older cards only').toBe(409)
    await edit(parent.id, { occurred_at: `${DAY}T14:30:00+03:30` })
    expect((await attach(parent.id, child.id)).status).toBe(200)
    expect(await (await undo(child.id, parent.id)).json(), 'its parent hangs under it by now').toMatchObject({ refusal: 'CYCLE' })
    await detach(parent.id)

    await edit(parent.id, { day: '2026-11-03' })
    expect(await (await undo(child.id, parent.id)).json()).toMatchObject({ refusal: 'OTHER_DAY' })
    expect(getCard(temp.db, child.id)).toMatchObject({ attached_to_card_id: null })

    const [first, second] = [await card(accountId, 'PLAN', '10:00'), await card(accountId, 'PLAN', '10:01')]
    const trade = await card(accountId, 'TRADE', '10:30', { from_plan_card_id: first.id })
    expect(await (await undo(trade.id, second.id)).json()).toMatchObject({ refusal: 'LINK_ELSEWHERE' })
  })

  it('never re-hangs a card: one drawn under another by now stays there, and a body that says anything else is refused', async () => {
    const { accountId, parent, child } = await pair()
    const other = await card(accountId, 'NOTE', '13:00')
    await detach(child.id)
    expect((await attach(child.id, other.id)).status).toBe(200)
    const before = rows()
    const refused = await undo(child.id, parent.id)
    expect([refused.status, await refused.json()]).toEqual([409, { error: 'this card was drawn under another one since' }])
    expect((await send('PUT', `/api/cards/${child.id}/attachment`, { parent_id: parent.id, undo: false })).status).toBe(400)
    expect(changed(before, rows())).toEqual({})
  })
})
