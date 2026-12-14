import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { UpdateCardInputSchema } from '../../shared/schemas/card-input.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { REVISION_HEADER } from '../../shared/card-revisions/header.ts'
import { createAccount } from '../repository/accounts.ts'
import { setMovedTo } from '../repository/card-feed-place.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { createCard, getCard, listAllCards } from '../repository/cards.ts'
import { addSimPlayer } from '../repository/sim-players.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { INSTANT, makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **A card made under another — one request, all or nothing** (UX-12 item 7, D-1115): `POST /api/cards` with
 * `under_card_id`. What a drag-attach writes, in the create's own transaction; whatever is refused leaves no card, no link
 * and no line of a history behind. Red-proofs, each against this file alone: the attach run after the transaction (a refused
 * child left written); `attachUnder` RETURNING its refusal (the card committed); the kind's check gone; the parent read in
 * any state; the 201 not re-read (its `attached_to_card_id` null); the link write dropped; the plan's link at another stamp.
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

async function account(name = 'Alpari-25K'): Promise<string> {
  const response = await send('POST', '/api/accounts', { name, account_type: 'PROP', broker: 'Alpari', opened_on: '2026-10-01', initial_balance_minor: 2_500_000 })
  return ((await response.json()) as { id: string }).id
}

const post = (accountId: string, kind: string, time: string, more: Record<string, unknown> = {}) =>
  send('POST', '/api/cards', { account_id: accountId, kind, day: DAY, occurred_at: `${DAY}T${time}:00+03:30`, ...more })

async function card(accountId: string, kind: string, time: string, more: Record<string, unknown> = {}): Promise<Card> {
  const response = await post(accountId, kind, time, more)
  expect(response.status, await response.clone().text()).toBe(201)
  return (await response.json()) as Card
}

/** Every card and every line of every history — what "nothing written" is judged by. */
const everything = () => ({
  cards: listAllCards(temp.db),
  revisions: temp.db.prepare('SELECT * FROM card_revisions ORDER BY id').all(),
  reminders: temp.db.prepare('SELECT * FROM reminders ORDER BY id').all(),
  snapshots: temp.db.prepare('SELECT * FROM breakout_snapshots ORDER BY card_id').all(),
})

async function refused(act: () => Response | Promise<Response>, status: number): Promise<Record<string, unknown>> {
  const before = everything()
  const response = await act()
  expect(response.status, await response.clone().text()).toBe(status)
  expect(everything()).toEqual(before)
  return (await response.json()) as Record<string, unknown>
}

describe('written as a drag-attach would have', () => {
  it('a #note under a #trade: attached in the 201 itself, one revision, the trade untouched', async () => {
    const accountId = await account()
    const trade = await card(accountId, 'TRADE', '10:00', { body: 'Long the retest.' })
    const before = listRevisions(temp.db, trade.id)

    const response = await post(accountId, 'NOTE', '10:05', { body: 'Held through the news.', under_card_id: trade.id })
    expect(response.status, await response.clone().text()).toBe(201)
    const note = (await response.json()) as Card
    expect(note.attached_to_card_id).toBe(trade.id)
    expect(getCard(temp.db, note.id)).toEqual(note)
    const revisions = listRevisions(temp.db, note.id)
    expect(revisions.map((one) => [one.seq, one.actor])).toEqual([[0, 'owner']])
    expect(response.headers.get(REVISION_HEADER)).toBe(String(revisions[0]?.id))
    expect(getCard(temp.db, trade.id)).toEqual(trade)
    expect(listRevisions(temp.db, trade.id)).toEqual(before)
  })

  it('a #analysis under a #plan: the plan is drawn from it now — a «دستی» line of the plan’s history, at the create’s own instant', async () => {
    const accountId = await account()
    const first = await card(accountId, 'ANALYSIS', '10:00')
    const plan = await card(accountId, 'PLAN', '10:10')
    expect(plan.analysis_card_id, 'BRK-1’s automatic link').toBe(first.id)
    clock = new Date('2026-11-02T10:20:00+03:30')

    const second = await card(accountId, 'ANALYSIS', '10:20', { under_card_id: plan.id })
    expect(second.attached_to_card_id).toBe(plan.id)
    expect(getCard(temp.db, plan.id)).toMatchObject({ analysis_card_id: second.id, attached_to_card_id: null })
    const line = listRevisions(temp.db, plan.id)[0]
    expect([line?.actor, line?.changes]).toEqual(['owner', [{ field: 'analysis_card_id', from: first.id, to: second.id }]])
    expect(Date.parse(line?.at ?? '')).toBe(Date.parse(second.created_at))
    expect(listRevisions(temp.db, second.id)).toHaveLength(1)
  })

  it('under a card that is itself under another, at its true depth; in the same minute, by the order of writing', async () => {
    const accountId = await account()
    const trade = await card(accountId, 'TRADE', '10:00')
    const note = await card(accountId, 'NOTE', '10:05', { under_card_id: trade.id })
    const deeper = await card(accountId, 'NOTE', '10:05', { under_card_id: note.id })
    expect([note.attached_to_card_id, deeper.attached_to_card_id]).toEqual([trade.id, note.id])
  })

  it('a #note with its reminder: all three in one', async () => {
    const accountId = await account()
    const trade = await card(accountId, 'TRADE', '10:00')
    const note = await card(accountId, 'NOTE', '10:05', { under_card_id: trade.id, reminder: { due_at: '2026-11-02T12:00:00+03:30', repeat: 'none', channels: { browser: true, telegram: false } } })
    expect(note.attached_to_card_id).toBe(trade.id)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM reminders WHERE card_id = ?').get(note.id)).toEqual({ n: 1 })
  })

  it('without it, a create is the create it always was', async () => {
    const accountId = await account()
    expect((await card(accountId, 'NOTE', '10:05')).attached_to_card_id).toBeNull()
  })

  it('and its answer is the card as it stands, its header the revision it was made with', async () => {
    const accountId = await account()
    const plan = await card(accountId, 'PLAN', '10:00', { grade: 'A' })
    for (const [made_as, more, grade] of [['NOTE', { body: 'Asia range.' }, null], ['TRADE', { from_plan_card_id: plan.id }, 'A']] as const) {
      const response = await post(accountId, made_as, '10:05', more)
      expect(response.status, await response.clone().text()).toBe(201)
      const made = (await response.json()) as Card
      expect(made).toEqual(getCard(temp.db, made.id))
      const revisions = listRevisions(temp.db, made.id)
      expect(revisions).toHaveLength(1)
      expect(response.headers.get(REVISION_HEADER)).toBe(String(revisions[0]?.id))
      expect(made.grade).toBe(grade)
    }
  })
})

describe('the drag’s own route, on the same sequence', () => {
  const drag = (childId: string, parentId: string) => send('PUT', `/api/cards/${childId}/attachment`, { parent_id: parentId })

  it('writes the link’s line at the request’s own instant — and, for a pair that has none, no line at all', async () => {
    const accountId = await account()
    const analysis = await card(accountId, 'ANALYSIS', '10:00')
    clock = new Date('2026-11-02T12:00:00+03:30') // past BRK-1's ninety minutes: the drop is what links it
    const plan = await card(accountId, 'PLAN', '12:00')
    const note = await card(accountId, 'NOTE', '12:05')
    clock = new Date('2026-11-02T12:34:56+03:30')
    expect((await drag(plan.id, analysis.id)).status).toBe(200)
    expect(Date.parse(listRevisions(temp.db, plan.id)[0]?.at ?? '')).toBe(clock.getTime())
    const before = temp.db.prepare('SELECT COUNT(*) AS n FROM card_revisions').get()
    expect((await drag(note.id, plan.id)).status).toBe(200)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM card_revisions').get()).toEqual(before)
  })
})

describe('refused, with nothing written — no card, no link, no line', () => {
  // FEED-MOVE-1 (D-1180): "before its parent" is before where the list draws it — what the form's own default reads too.
  it('a card before the place he moved its parent to; taken the second after it', async () => {
    const accountId = await account()
    const plan = await card(accountId, 'PLAN', '10:00')
    setMovedTo(temp.db, plan.id, { at: '2026-11-02T08:30:00.000Z', index: 9.5 }) // 12:00
    expect(await refused(() => post(accountId, 'NOTE', '11:59', { under_card_id: plan.id }), 409)).toMatchObject({ refusal: 'NOT_ABOVE' })
    const response = await post(accountId, 'NOTE', '12:00', { occurred_at: `${DAY}T12:00:01+03:30`, under_card_id: plan.id })
    expect(response.status, await response.clone().text()).toBe(201)
  })

  it('a card before its parent, on another day, of another account', async () => {
    const accountId = await account()
    const other = await account('Other')
    const trade = await card(accountId, 'TRADE', '10:00')
    expect(await refused(() => post(accountId, 'NOTE', '09:59', { under_card_id: trade.id }), 409)).toMatchObject({ refusal: 'NOT_ABOVE' })
    expect(await refused(() => post(accountId, 'NOTE', '10:05', { day: '2026-11-03', occurred_at: '2026-11-03T10:05:00+03:30', under_card_id: trade.id }), 409)).toMatchObject({ refusal: 'OTHER_DAY' })
    expect(await refused(() => post(other, 'NOTE', '10:05', { under_card_id: trade.id }), 409)).toMatchObject({ refusal: 'OTHER_ACCOUNT' })
  })

  it('a refusal after the plan’s link could have been moved leaves the plan as it was', async () => {
    const accountId = await account()
    const plan = await card(accountId, 'PLAN', '11:00')
    expect(await refused(() => post(accountId, 'ANALYSIS', '10:00', { under_card_id: plan.id }), 409)).toMatchObject({ refusal: 'NOT_ABOVE' })
  })

  it('a parent in the bin, or one that never was', async () => {
    const accountId = await account()
    const trade = await card(accountId, 'TRADE', '10:00')
    deleteCard(temp.db, trade.id, '2026-11-02T10:01:00+03:30')
    expect(await refused(() => post(accountId, 'NOTE', '10:05', { under_card_id: trade.id }), 409)).toMatchObject({ refusal: 'DELETED' })
    expect(await refused(() => post(accountId, 'NOTE', '10:05', { under_card_id: '00000000-0000-4000-8000-0000000000aa' }), 409)).toMatchObject({ refusal: 'DELETED' })
  })

  it('a kind the registry does not offer — and a body that is not an id', async () => {
    const accountId = await account()
    const plan = await card(accountId, 'PLAN', '10:00')
    expect(await refused(() => post(accountId, 'TRADE', '10:05', { under_card_id: plan.id }), 400)).toEqual({ error: 'this kind is not made under another card' })
    expect(await refused(() => post(accountId, 'PLAN', '10:05', { under_card_id: plan.id }), 400)).toEqual({ error: 'this kind is not made under another card' })
    await refused(() => post(accountId, 'NOTE', '10:05', { under_card_id: 'not-an-id' }), 400)
  })

  it('a plan’s own write refused takes the card with it', async () => {
    const accountId = await account()
    const plan = await card(accountId, 'PLAN', '10:00')
    temp.db.exec(`CREATE TRIGGER no_link BEFORE UPDATE OF analysis_card_id ON cards WHEN OLD.kind = 'PLAN' BEGIN SELECT RAISE(ABORT, 'no link today'); END`)
    await refused(() => post(accountId, 'ANALYSIS', '10:05', { under_card_id: plan.id }), 400)
  })

  it('anything on the simulator player’s account', async () => {
    const his = createAccount(temp.db, makeAccount({ name: 'Sim', account_type: 'SIM', mt5_account_number: 10_000_001 })).id
    const twin = createAccount(temp.db, makeAccount({ name: 'Mechanical · Sim', account_type: 'SIM', mt5_account_number: 10_500_001 })).id
    addSimPlayer(temp.db, 'SIM', { account_id: twin, of_account_id: his, is_on: true, switched_at: INSTANT, created_at: INSTANT })
    const plan = createCard(temp.db, makeCardOfKind(twin, CARD_KINDS.PLAN, { day: DAY, occurred_at: `${DAY}T10:00:00+03:30`, symbol: 'XAUUSD', direction: 'LONG' }), { by: 'system' })
    await refused(() => post(twin, 'NOTE', '10:05', { under_card_id: plan.id }), 400)
  })

  it('a patch never carries it, and nothing re-attaches an existing card', async () => {
    expect(UpdateCardInputSchema.safeParse({ under_card_id: '00000000-0000-4000-8000-0000000000aa' }).success).toBe(false)
    const accountId = await account()
    const trade = await card(accountId, 'TRADE', '10:00')
    const note = await card(accountId, 'NOTE', '10:05')
    await refused(() => send('PATCH', `/api/cards/${note.id}`, { under_card_id: trade.id }), 400)
  })
})
