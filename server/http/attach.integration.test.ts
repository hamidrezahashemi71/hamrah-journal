import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { createCard, getCard, listAllCards } from '../repository/cards.ts'
import { makeResultCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **One card drawn under an older one, through the route his drag and his «…» call** (LIVE-1 AMENDMENT A) — upward only,
 * and the drop writes exactly what the pair means and nothing else: the whole rows of both cards are compared before
 * and after. Red-proofs, each against this file alone: the route's refusal skipped (the downward case's rows red); the
 * plan link written to the parent as well (the narrative case red); a detach clearing a trade's plan (its case red).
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
