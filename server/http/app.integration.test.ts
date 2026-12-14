import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createApp } from './app.ts'
import { createCardImage } from '../repository/card-images.ts'
import { CARD_KIND_LIST, WRITABLE_KIND_LIST } from '../../shared/card-kinds/index.ts'
import type { CardKindDefinition } from '../../shared/card-kinds/types.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { NESTING_COLUMNS, SYNC_ONLY_STOP_COLUMNS } from '../../shared/schemas/card-input.ts'
import { COPY_ORIGIN_COLUMNS } from '../../shared/schemas/card-authorship.ts'
import { EXCURSION_COLUMNS } from '../../shared/schemas/excursion-facts.ts'
import { EXIT_FACT_COLUMNS } from '../../shared/schemas/exit-facts.ts'
import { FEED_PLACE_COLUMNS } from '../../shared/schemas/feed-place.ts'
import { MISSED_COLUMNS } from '../../shared/schemas/missed-facts.ts'
import { TYPED_RISK_COLUMNS } from '../../shared/schemas/typed-risk.ts'
import { createCard } from '../repository/cards.ts'
import { makeCardOfKind, makeImage, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * The routes, exercised through `app.request()` — no port, no server process, but real SQL and a
 * real media directory underneath. The clock and the id generator are injected, so every
 * assertion below is exact rather than "something that looks like a timestamp".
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

const post = (path: string, body: unknown) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const patch = (path: string, body: unknown) =>
  app.request(path, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const validAccount = {
  name: 'Prop challenge',
  account_type: 'PROP',
  broker: 'FTMO',
  opened_on: '2026-09-01',
  initial_balance_minor: 1_000_000,
}

async function createAccount(): Promise<string> {
  const response = await post('/api/accounts', validAccount)
  const account = (await response.json()) as { id: string }
  return account.id
}

describe('accounts', () => {
  it('creates one, assigning the id and both timestamps at the edge', async () => {
    const response = await post('/api/accounts', validAccount)
    expect(response.status).toBe(201)

    expect(await response.json()).toEqual({
      ...validAccount,
      currency: 'USD', // the schema default, applied on the way in
      risk_pct_max_bp: null, // no thresholds unless he sets them (D-138)
      rr_min_hundredths: null,
      daily_loss_max_bp: null, // no daily limit either (D-205)
      mt5_account_number: null, // and bound to no broker account until a sync asks (D-244)
      archived_at: null, // and on the list: only the archive route puts one away (D-366)
      id: '00000000-0000-4000-8000-000000000001',
      created_at: AT,
      updated_at: AT,
    })
  })

  /** D-139, through the route: `zValidator` parses the patch too, so the defaults had two ways in. */
  it('a patch naming only the name leaves the currency and the thresholds as they were', async () => {
    const created = (await (
      await post('/api/accounts', { ...validAccount, currency: 'EUR', risk_pct_max_bp: 100, rr_min_hundredths: 200 })
    ).json()) as { id: string }

    const response = await app.request(`/api/accounts/${created.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Renamed' }),
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      name: 'Renamed',
      currency: 'EUR',
      risk_pct_max_bp: 100,
      rr_min_hundredths: 200,
    })
  })

  it('rejects an invalid body with 400 and does not create anything', async () => {
    const response = await post('/api/accounts', { ...validAccount, account_type: 'REAL' })
    expect(response.status).toBe(400)

    const list = await (await app.request('/api/accounts')).json()
    expect(list).toEqual([])
  })

  it('refuses a client-supplied id — the server owns it', async () => {
    const response = await post('/api/accounts', { ...validAccount, id: 'whatever' })
    expect(response.status).toBe(400)
  })

  it('lists, reads, and 404s an unknown id', async () => {
    const id = await createAccount()

    expect(await (await app.request('/api/accounts')).json()).toHaveLength(1)
    expect((await app.request(`/api/accounts/${id}`)).status).toBe(200)

    const missing = await app.request('/api/accounts/00000000-0000-4000-8000-000000000999')
    expect(missing.status).toBe(404)
  })

  it('patches a field and restamps updated_at only', async () => {
    const id = await createAccount()
    const response = await patch(`/api/accounts/${id}`, { broker: 'Pepperstone' })

    expect(response.status).toBe(200)
    const account = (await response.json()) as Record<string, unknown>
    expect(account.broker).toBe('Pepperstone')
    expect(account.name).toBe(validAccount.name)
    expect(account.created_at).toBe(AT)
  })

  it('reports the true child counts for a delete confirmation', async () => {
    const accountId = await createAccount()
    await post('/api/cards', { account_id: accountId, kind: 'ANALYSIS' })
    await post('/api/cards', { account_id: accountId, kind: 'NOTE' })

    expect(await (await app.request(`/api/accounts/${accountId}/counts`)).json()).toEqual({
      cards: 2,
      images: 0,
      reviews: 0,
      price_alerts: 0,
      contexts: 0,
      reminders: 0,
      tags: 0,
      revisions: 0,
      moods: 0,
      day_ends: 0, pauses: 0, chart_levels: 0,
      executor_orders: 0, settlements: 0,
      live_orders: 0,
      wait_tasks: 0,
      ai_days: 0,
      lessons: 0,
      routines: 0,
      tagged_lessons: 0,
    })
  })

  it('deletes an account and cascades its cards away', async () => {
    const accountId = await createAccount()
    await post('/api/cards', { account_id: accountId, kind: 'ANALYSIS' })

    const response = await app.request(`/api/accounts/${accountId}`, { method: 'DELETE' })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ cards: 1, images: 0, reviews: 0, price_alerts: 0, contexts: 0, reminders: 0, tags: 0, revisions: 0, moods: 0, day_ends: 0, pauses: 0, chart_levels: 0, executor_orders: 0, settlements: 0, live_orders: 0, wait_tasks: 0, ai_days: 0, lessons: 0, routines: 0, tagged_lessons: 0 })

    expect((await app.request(`/api/accounts/${accountId}`)).status).toBe(404)
    expect(await (await app.request('/api/accounts')).json()).toEqual([])
  })
})

describe('cards', () => {
  it('fills the day, the instant and the sort index from the edge', async () => {
    const accountId = await createAccount()
    const response = await post('/api/cards', { account_id: accountId, kind: 'ANALYSIS' })

    expect(response.status).toBe(201)
    const card = (await response.json()) as Record<string, unknown>

    // The clock is fixed at 23:30 Tehran, so the journal day is that local date.
    expect(card.day).toBe('2026-09-09')
    expect(card.occurred_at).toBe(AT)
    expect(card.sort_index).toBe(0)
    expect(card.body).toBe('')
    expect(card.timeframe).toBeNull()
  })

  it('gives each new card in a day the next sort index', async () => {
    const accountId = await createAccount()
    const indexes: unknown[] = []
    for (let i = 0; i < 3; i++) {
      const response = await post('/api/cards', { account_id: accountId, kind: 'NOTE' })
      indexes.push(((await response.json()) as { sort_index: number }).sort_index)
    }
    expect(indexes).toEqual([0, 1, 2])
  })

  it('restarts the sort index in a different day', async () => {
    const accountId = await createAccount()
    await post('/api/cards', { account_id: accountId, kind: 'NOTE' })
    const other = await post('/api/cards', {
      account_id: accountId,
      kind: 'NOTE',
      day: '2026-09-10',
    })
    expect(((await other.json()) as { sort_index: number }).sort_index).toBe(0)
  })

  it('rejects a card whose kind may not carry what was sent', async () => {
    const accountId = await createAccount()
    const response = await post('/api/cards', {
      account_id: accountId,
      kind: 'NOTE',
      profit_minor: 500,
      loss_minor: 0,
    })
    expect(response.status).toBe(400)
    expect(((await response.json()) as { error: string }).error).toMatch(/profit_minor/)
  })

  /** 23B-4: a `#balance` is the broker's fact, written by a sync only — never created or edited by a request. */
  it('refuses to create a card of a kind only a sync writes', async () => {
    const accountId = await createAccount()
    const response = await post('/api/cards', {
      account_id: accountId, kind: 'BALANCE', amount_minor: 50_000, mt5_ticket: 'DEAL:400000001', mt5_broker_time: '2026-10-06T16:31:40',
    })
    expect(response.status).toBe(400)
    // The validator answers with the schema's issues; the sentence is the refinement's own.
    expect(JSON.stringify(await response.json())).toMatch(/written by a sync only/)
  })

  /** D-357 (1), 23B-5 (D-361): what a change of the initial balance warns about rides on the account's own read. */
  it('reads an account with its #balance cards before its first trade, and none after it', async () => {
    const accountId = await createAccount()
    const balanceKind = CARD_KIND_LIST.find((kind) => kind.entry === 'sync-only') as CardKindDefinition
    const at = (time: string, ticket: number) => ({
      day: '2026-10-06', occurred_at: `2026-10-06T${time}+03:30`, amount_minor: 50_000, mt5_ticket: `DEAL:${String(ticket)}`, mt5_broker_time: '2026-10-06T09:00:00',
    })
    const before = createCard(temp.db, makeCardOfKind(accountId, balanceKind, at('09:38:11', 400_000_001)), { by: 'owner' })
    createCard(temp.db, makeTradeCard(accountId, { day: '2026-10-06', occurred_at: '2026-10-06T12:05:33+03:30' }), { by: 'owner' })
    createCard(temp.db, makeCardOfKind(accountId, balanceKind, at('16:31:40', 400_000_002)), { by: 'owner' })
    const read = (await (await app.request(`/api/accounts/${accountId}`)).json()) as { opening_balance_cards: Card[] }
    expect(read.opening_balance_cards.map((card) => card.id)).toEqual([before.id])
  })

  /** Owner's ruling, 23B-5 (D-360): his text on any kind — the broker's facts on a synced deposit stay as MetaTrader wrote them. */
  it('takes his text on a card only a sync writes, and refuses a change to its amount or its time', async () => {
    const accountId = await createAccount()
    const synced = createCard(temp.db, makeCardOfKind(accountId, CARD_KIND_LIST.find((kind) => kind.entry === 'sync-only') as CardKindDefinition), { by: 'owner' })
    const dayOf = async () => ((await (await app.request(`/api/accounts/${accountId}/days/${synced.day}`)).json()) as { cards: Card[] }).cards

    for (const change of [{ amount_minor: synced.amount_minor === 1 ? 2 : 1 }, { occurred_at: '2026-10-07T09:00:00+03:30' }]) {
      const refused = await patch(`/api/cards/${synced.id}`, { body: 'typed over', ...change })
      expect(refused.status).toBe(400)
      expect(((await refused.json()) as { error: string }).error).toMatch(/only its text is edited, not (amount_minor|occurred_at)/)
      expect(await dayOf()).toEqual([synced])
    }

    // The time sent back unchanged beside the text is no change, and passes.
    const taken = await patch(`/api/cards/${synced.id}`, { body: 'the bonus deposit', occurred_at: synced.occurred_at })
    expect(taken.status).toBe(200)
    expect(await dayOf()).toMatchObject([{ id: synced.id, body: 'the bonus deposit', amount_minor: synced.amount_minor, mt5_ticket: synced.mt5_ticket }])
  })

  it('rejects a card for an account that does not exist, as a 400 not a 500', async () => {
    const response = await post('/api/cards', {
      account_id: '00000000-0000-4000-8000-000000000999',
      kind: 'NOTE',
    })
    expect(response.status).toBe(400)
    expect(((await response.json()) as { error: string }).error).toMatch(/FOREIGN KEY/)
  })

  it('patches a card, and 404s an unknown one', async () => {
    const accountId = await createAccount()
    const created = await post('/api/cards', { account_id: accountId, kind: 'ANALYSIS' })
    const { id } = (await created.json()) as { id: string }

    const updated = await patch(`/api/cards/${id}`, { body: 'Swept the Asia high.' })
    expect(((await updated.json()) as { body: string }).body).toBe('Swept the Asia high.')

    expect((await patch('/api/cards/00000000-0000-4000-8000-000000000999', { body: 'x' })).status).toBe(
      404,
    )
  })

  /** SPEC.md §5: a card that changes day "moves to that tab and re-indexes at the end". */
  it('re-indexes a card at the end of the day it is moved to', async () => {
    const accountId = await createAccount()

    // Two cards already sit in the target day, at 0 and 1.
    await post('/api/cards', { account_id: accountId, kind: 'NOTE', day: '2026-09-11' })
    await post('/api/cards', { account_id: accountId, kind: 'NOTE', day: '2026-09-11' })

    // A card in another day, holding sort_index 0.
    const created = await post('/api/cards', { account_id: accountId, kind: 'NOTE', day: '2026-09-09' })
    const moving = (await created.json()) as { id: string; sort_index: number }
    expect(moving.sort_index).toBe(0)

    const moved = await patch(`/api/cards/${moving.id}`, { day: '2026-09-11' })
    const result = (await moved.json()) as { day: string; sort_index: number }

    // Without the re-index it would keep index 0 and collide with what is already there.
    expect(result.day).toBe('2026-09-11')
    expect(result.sort_index).toBe(2)
  })

  it('leaves the sort index alone when the day is not changing', async () => {
    const accountId = await createAccount()
    await post('/api/cards', { account_id: accountId, kind: 'NOTE' })
    const created = await post('/api/cards', { account_id: accountId, kind: 'NOTE' })
    const { id } = (await created.json()) as { id: string }

    const updated = await patch(`/api/cards/${id}`, { body: 'edited' })
    expect(((await updated.json()) as { sort_index: number }).sort_index).toBe(1)
  })

  it("refuses a client-supplied sort_index — position is the server's to assign", async () => {
    const accountId = await createAccount()
    const created = await post('/api/cards', { account_id: accountId, kind: 'NOTE' })
    const { id } = (await created.json()) as { id: string }

    expect((await patch(`/api/cards/${id}`, { sort_index: 999 })).status).toBe(400)
  })

  /**
   * What the delete confirmation reads (SPEC.md §5). Zero for every card the UI can make today;
   * the images are put in through the repository here precisely because day 8 owns the route
   * that will make them — the point is that this endpoint already reports them correctly.
   */
  it('reports the true image count for a delete confirmation, and 404s an unknown card', async () => {
    const accountId = await createAccount()
    const created = await post('/api/cards', { account_id: accountId, kind: 'ANALYSIS' })
    const { id } = (await created.json()) as { id: string }

    const bare = await app.request(`/api/cards/${id}/counts`)
    expect(bare.status).toBe(200)
    expect(await bare.json()).toEqual({ images: 0 })

    for (const index of [0, 1, 2]) {
      createCardImage(temp.db, makeImage(id, { sort_index: index }), { by: 'owner' })
    }
    expect(await (await app.request(`/api/cards/${id}/counts`)).json()).toEqual({ images: 3 })

    const missing = await app.request('/api/cards/00000000-0000-4000-8000-000000000404/counts')
    expect(missing.status).toBe(404)
  })

  it('deletes a card and reports how many images went with it', async () => {
    const accountId = await createAccount()
    const created = await post('/api/cards', { account_id: accountId, kind: 'NOTE' })
    const { id } = (await created.json()) as { id: string }

    const response = await app.request(`/api/cards/${id}`, { method: 'DELETE' })
    expect(await response.json()).toEqual({ images: 0 })
    expect((await app.request(`/api/cards/${id}`, { method: 'DELETE' })).status).toBe(404)
  })
})

/**
 * `PHASE2_PLAN_CARD_SPEC.md` Part 3 §14 — the denominator, frozen at the moment of the save.
 *
 * The reason it is stored rather than derived like everything else: a plan's risk percentage is a
 * function of the balance **then**, and recomputing it against today's balance reports a figure
 * that was never true. Plan at $10,000 risking 1%, and three weeks later at $12,000 the same card
 * reads 0.83% — a number nobody chose.
 */
/**
 * The columns a client never sends: the id, the position within the day, the timestamps, and the
 * balance the position was sized against. All four are the server's to assign, and the create
 * schema omits every one — so a body carrying one is refused rather than honoured.
 */
// The six stop columns are the day sync's (0017, D-375): a create body may not carry them either. Nor a result's
// three exit facts (0024, D-460) and a trade's four excursion figures (0026, D-475), which are MetaTrader's. Nor a
// plan's either/or group (0030), which only the scenario route writes.
// `starred` (0036) is in no request body: ★ has its own route (D-594) — and nor are his marks (0058, D-913).
const SERVER_OWNED = ['id', 'ref', 'sort_index', 'created_at', 'updated_at', 'balance_at_plan_minor', 'deleted_at', 'settles_card_id', 'mt5_position_ticket', 'scenario_group_id', 'starred', 'day_tack', 'body_marks', 'show_on_chart', 'triggered_at', 'order_type', ...TYPED_RISK_COLUMNS, ...FEED_PLACE_COLUMNS, ...NESTING_COLUMNS, ...MISSED_COLUMNS, ...SYNC_ONLY_STOP_COLUMNS, ...EXIT_FACT_COLUMNS, ...COPY_ORIGIN_COLUMNS, ...EXCURSION_COLUMNS]

/** A legal create body for any kind, built from that kind's own schema and stripped of the above. */
function createBodyFor(accountId: string, definition: CardKindDefinition): Record<string, unknown> {
  const card: Record<string, unknown> = makeCardOfKind(accountId, definition)
  return Object.fromEntries(Object.entries(card).filter(([key]) => !SERVER_OWNED.includes(key)))
}

describe('the balance a position was sized against', () => {
  it('is written from the derived balance at the moment the card is created', async () => {
    const accountId = await createAccount()

    // +250.00 against an opening 10,000.00, so anything written after it is sized against 10,250.
    await post('/api/cards', {
      account_id: accountId,
      kind: 'RESULT',
      occurred_at: '2026-09-09T10:00:00+03:30',
      profit_minor: 25_000,
      loss_minor: 0,
    })

    const created = await post('/api/cards', { account_id: accountId, kind: 'TRADE' })
    const card = (await created.json()) as { balance_at_plan_minor: number | null }

    expect(card.balance_at_plan_minor).toBe(1_025_000)
  })

  /**
   * **It cannot be sent by a client.** It is omitted from `CreateCardInput`, and the payload
   * schemas are strict, so a body carrying it is refused outright rather than quietly overwriting
   * the figure the server computed. That matters more than it looks: this number is the
   * denominator of every risk percentage the card will ever display.
   */
  it('is refused when a client tries to supply one', async () => {
    const accountId = await createAccount()

    const response = await post('/api/cards', {
      account_id: accountId,
      kind: 'TRADE',
      balance_at_plan_minor: 5_000_000,
    })

    expect(response.status).toBe(400)
  })

  /**
   * A kind that carries no position gets no balance snapshot, and the CHECK would refuse one.
   *
   * **Which kinds those are is read off the registry, not listed here.** The route decides the
   * same way — a column belongs to a kind exactly when that kind's payload schema declares it
   * (D-015) — so a test that named three kinds would be a second copy of the rule, and would go
   * quietly out of date the moment a fifth kind arrived. Only the kinds a request may create (23B-4): a sync-only kind is
   * refused before this column is reached, and its own null is written by the sync (`reconciliation.integration`).
   */
  it.each(
    WRITABLE_KIND_LIST.filter((kind) => !Object.hasOwn(kind.schema.shape, 'balance_at_plan_minor')),
  )('is null on a $id', async (definition) => {
    const accountId = await createAccount()
    const created = await post('/api/cards', createBodyFor(accountId, definition))
    expect(created.status).toBe(201)

    const card = (await created.json()) as { balance_at_plan_minor: number | null }
    expect(card.balance_at_plan_minor).toBeNull()
  })

  /**
   * Written once. An edit that moves the entry must not re-freeze the denominator against today's
   * balance — that would quietly rewrite what the card says he risked, weeks after the fact.
   */
  it('does not move when the card is edited later', async () => {
    const accountId = await createAccount()
    const created = await post('/api/cards', { account_id: accountId, kind: 'TRADE' })
    const { id } = (await created.json()) as { id: string }

    await post('/api/cards', {
      account_id: accountId,
      kind: 'RESULT',
      profit_minor: 50_000,
      loss_minor: 0,
    })

    const updated = await patch(`/api/cards/${id}`, { body: 'Corrected the note.' })
    const card = (await updated.json()) as { balance_at_plan_minor: number | null }

    expect(card.balance_at_plan_minor).toBe(1_000_000)
  })
})

/** The position columns, end to end through the routes he will actually use. */
describe('a trade carrying a position', () => {
  const POSITION_BODY = {
    kind: 'TRADE',
    symbol: 'XAUUSD',
    direction: 'LONG',
    entry_price_scaled: 439_412,
    stop_price_scaled: 438_941,
    target_price_scaled: 440_354,
    volume_lots_hundredths: 2,
    risk_input_mode: 'PERCENT',
    risk_pct_bp: 100,
  }

  it('saves and reads back every column', async () => {
    const accountId = await createAccount()
    const created = await post('/api/cards', { account_id: accountId, ...POSITION_BODY })

    expect(created.status).toBe(201)
    expect(await created.json()).toMatchObject(POSITION_BODY)
  })

  /**
   * The refusal a person can read, not a `SQLITE_CONSTRAINT` string (D-025). `CardSchema` catches
   * the reversed stop before SQLite does, and the message names the field it is about.
   */
  it('refuses a LONG whose stop is above the entry, in a sentence', async () => {
    const accountId = await createAccount()
    const response = await post('/api/cards', {
      account_id: accountId,
      ...POSITION_BODY,
      stop_price_scaled: 439_500,
    })

    expect(response.status).toBe(400)
    expect(((await response.json()) as { error: string }).error).toMatch(/below the entry/)
  })

  it('refuses a position on a kind that carries none', async () => {
    const accountId = await createAccount()
    const response = await post('/api/cards', {
      account_id: accountId,
      ...POSITION_BODY,
      kind: 'NOTE',
    })

    expect(response.status).toBe(400)
  })

  it('refuses a symbol that is not in the instruments table', async () => {
    const accountId = await createAccount()
    const response = await post('/api/cards', {
      account_id: accountId,
      ...POSITION_BODY,
      symbol: 'BTCUSD',
    })

    expect(response.status).toBe(400)
  })
})

describe('the month view', () => {
  it('returns a count per day and the account balance', async () => {
    const accountId = await createAccount()
    await post('/api/cards', { account_id: accountId, kind: 'NOTE', day: '2026-09-01' })
    await post('/api/cards', { account_id: accountId, kind: 'NOTE', day: '2026-09-09' })
    await post('/api/cards', { account_id: accountId, kind: 'NOTE', day: '2026-09-09' })
    await post('/api/cards', { account_id: accountId, kind: 'NOTE', day: '2026-10-01' })

    expect(await (await app.request(`/api/accounts/${accountId}/months/2026-09`)).json()).toEqual({
      month: '2026-09',
      days: [
        { day: '2026-09-01', count: 1, closed_n: 0, net_minor: null },
        { day: '2026-09-09', count: 2, closed_n: 0, net_minor: null },
      ],
      balance_minor: 1_000_000,
      performance: { change_minor: 0, change_bp: 0, drawdown_minor: 0, drawdown_bp: 0, peak_day: '2026-09-01' },
      // PROP-2 (D-677): no phase set, so no challenge tracker.
      challenge: null,
    })
  })

  /** FIELD-1A (D-573): a tab's closed trades and its net — the day's own, a deleted result not in it. */
  it('carries the closed trades and the net of each day, leaving a deleted result out', async () => {
    const accountId = await createAccount()
    await post('/api/cards', { account_id: accountId, kind: 'RESULT', day: '2026-09-02', profit_minor: 20_000, loss_minor: 0 })
    await post('/api/cards', { account_id: accountId, kind: 'RESULT', day: '2026-09-02', profit_minor: 0, loss_minor: 3_000 })
    await post('/api/cards', { account_id: accountId, kind: 'RESULT', day: '2026-09-03', profit_minor: 0, loss_minor: 5_000 })
    const deleted = (await (await post('/api/cards', { account_id: accountId, kind: 'RESULT', day: '2026-09-03', profit_minor: 90_000, loss_minor: 0 })).json()) as { id: string }
    expect((await app.request(`/api/cards/${deleted.id}`, { method: 'DELETE' })).status).toBeLessThan(300)
    await post('/api/cards', { account_id: accountId, kind: 'NOTE', day: '2026-09-04' })

    const { days } = (await (await app.request(`/api/accounts/${accountId}/months/2026-09`)).json()) as { days: unknown[] }
    expect(days).toEqual([
      { day: '2026-09-02', count: 2, closed_n: 2, net_minor: 17_000 },
      { day: '2026-09-03', count: 1, closed_n: 1, net_minor: -5_000 },
      { day: '2026-09-04', count: 1, closed_n: 0, net_minor: null },
    ])
  })

  /** HEADER-1 (D-558): a deposit moves the balance and neither the change since the start nor the fall from the high. */
  it('leaves a deposit out of the header figures and measures the fall from the highest end of day', async () => {
    const accountId = await createAccount()
    await post('/api/cards', { account_id: accountId, kind: 'RESULT', day: '2026-09-02', profit_minor: 20_000, loss_minor: 0 })
    await post('/api/cards', { account_id: accountId, kind: 'RESULT', day: '2026-09-03', profit_minor: 0, loss_minor: 5_000 })
    const balanceKind = CARD_KIND_LIST.find((kind) => kind.entry === 'sync-only') as CardKindDefinition
    createCard(temp.db, makeCardOfKind(accountId, balanceKind, {
      day: '2026-09-03', occurred_at: '2026-09-03T12:00:00+03:30', amount_minor: 50_000, mt5_ticket: 'DEAL:400000009', mt5_broker_time: '2026-09-03T08:30:00',
    }), { by: 'owner' })

    // 10,000.00 + 200.00 − 50.00 + a 500.00 deposit. Change: 150.00 / 10,000.00 = 1.50%.
    // Peak: +200.00 at the end of 09-02; fall: 50.00 / 10,200.00 = 0.4901…% → 49 bp.
    expect(await (await app.request(`/api/accounts/${accountId}/months/2026-09`)).json()).toMatchObject({
      balance_minor: 1_065_000,
      performance: { change_minor: 15_000, change_bp: 150, drawdown_minor: 5_000, drawdown_bp: 49, peak_day: '2026-09-02' },
    })
  })

  it('404s for an account that does not exist', async () => {
    const response = await app.request('/api/accounts/00000000-0000-4000-8000-000000000999/months/2026-09')
    expect(response.status).toBe(404)
  })
})

describe('the day view and the balance', () => {
  it('carries the running balance after each Result card', async () => {
    const accountId = await createAccount()

    // +250.00 then -75.50 against an opening 10,000.00.
    await post('/api/cards', {
      account_id: accountId,
      kind: 'RESULT',
      occurred_at: '2026-09-09T10:00:00+03:30',
      profit_minor: 25_000,
      loss_minor: 0,
    })
    await post('/api/cards', {
      account_id: accountId,
      kind: 'RESULT',
      occurred_at: '2026-09-09T12:00:00+03:30',
      profit_minor: 0,
      loss_minor: 7_550,
    })

    const body = (await (await app.request(`/api/accounts/${accountId}/days/2026-09-09`)).json()) as {
      cards: { id: string; kind: string }[]
      balances: Record<string, number>
      balance_minor: number
    }

    const [first, second] = body.cards
    expect(body.balances[first!.id]).toBe(1_025_000)
    expect(body.balances[second!.id]).toBe(1_017_450)
    expect(body.balance_minor).toBe(1_017_450)
  })

  it('moves the balance by exactly the delta when a Result is edited', async () => {
    const accountId = await createAccount()
    const created = await post('/api/cards', {
      account_id: accountId,
      kind: 'RESULT',
      profit_minor: 25_000,
      loss_minor: 0,
    })
    const { id } = (await created.json()) as { id: string }

    const before = await readBalance(accountId)
    await patch(`/api/cards/${id}`, { profit_minor: 30_000 })
    const after = await readBalance(accountId)

    expect(after - before).toBe(5_000)
  })

  it('corrects the balance when a Result is deleted, because nothing was cached', async () => {
    const accountId = await createAccount()
    const created = await post('/api/cards', {
      account_id: accountId,
      kind: 'RESULT',
      profit_minor: 25_000,
      loss_minor: 0,
    })
    const { id } = (await created.json()) as { id: string }

    expect(await readBalance(accountId)).toBe(1_025_000)
    await app.request(`/api/cards/${id}`, { method: 'DELETE' })
    expect(await readBalance(accountId)).toBe(1_000_000)
  })

  /**
   * **R-b through the route** (D-312, 23B-1c): a synced `#trade`'s own commission moves every figure the day and
   * the month show — the running point, the header and the day's loss — by the one function they all share.
   * The trade is written through the repository because only a sync writes its costs; the form cannot.
   */
  it('counts a #trade’s own commission in the balance, the running point and the day’s loss', async () => {
    const accountId = await createAccount()
    const trade = createCard(
      temp.db,
      makeTradeCard(accountId, { mt5_ticket: 'DEAL:341997839', commission_minor: -7, swap_minor: 0 }), { by: 'owner' },
    )

    expect(await readBalance(accountId)).toBe(999_993)
    const day = (await (await app.request(`/api/accounts/${accountId}/days/2026-09-09`)).json()) as {
      balances: Record<string, number>
      balance_minor: number
      day_net_minor: number
    }
    expect(day.balances[trade.id]).toBe(999_993)
    expect(day.balance_minor).toBe(999_993)
    expect(day.day_net_minor).toBe(-7)
  })

  /**
   * **The accounts list shows the balance now, by the same path** (23B-1d). His case: Alpari_Demo_2 read
   * 10,000.00 «اولیه» on `#/accounts` while its day view said 9,999.56. A commission and a result both move it, and
   * it is the month header's figure exactly — the initial balance still beside it, untouched.
   */
  it('lists each account with its balance now, equal to its month header', async () => {
    const accountId = await createAccount()
    createCard(temp.db, makeTradeCard(accountId, { mt5_ticket: 'DEAL:341997839', commission_minor: -7, swap_minor: -2 }), { by: 'owner' })
    await post('/api/cards', { account_id: accountId, kind: 'RESULT', profit_minor: 0, loss_minor: 413 })

    const listed = (await (await app.request('/api/accounts')).json()) as { id: string; initial_balance_minor: number; balance_minor: number }[]
    const row = listed.find((account) => account.id === accountId)
    expect(row?.initial_balance_minor).toBe(1_000_000)
    expect(row?.balance_minor).toBe(1_000_000 - 7 - 2 - 413)
    expect(row?.balance_minor).toBe(await readBalance(accountId))
  })

  /** Only the day sync may set a result's trade (D-334): the create route refuses the column outright. */
  it('refuses a #result that names the trade it settles', async () => {
    const accountId = await createAccount()
    const trade = createCard(temp.db, makeTradeCard(accountId), { by: 'owner' })
    const response = await post('/api/cards', {
      account_id: accountId, kind: 'RESULT', profit_minor: 100, loss_minor: 0, settles_card_id: trade.id,
    })
    expect(response.status).toBe(400)
  })

  async function readBalance(accountId: string): Promise<number> {
    const response = await app.request(`/api/accounts/${accountId}/months/2026-09`)
    return ((await response.json()) as { balance_minor: number }).balance_minor
  }
})

/**
 * `/api/health` and the backup routes, through the real HTTP surface.
 *
 * The health assertions are small on purpose. Their value is not in what they check here — it is
 * that the endpoint exists and answers with a *resolved* path, so the e2e run can ask one
 * question before its first spec and refuse to talk to the wrong journal (D-039/D-053/D-060/D-070).
 */
describe('health', () => {
  it('reports the resolved data root, not what it was configured with', async () => {
    const response = await app.request('/api/health')
    expect(response.status).toBe(200)

    const body = (await response.json()) as Record<string, unknown>
    expect(body.data_root).toBe(temp.dataRoot)
    expect(body.media_root).toBe(temp.mediaRoot)
    expect(body.backups_root).toBe(temp.backupsRoot)
    // Which process answered. When two servers are fighting over a port, this is the only field
    // that can tell them apart — they both claim the same port by definition.
    expect(body.pid).toBe(process.pid)
  })

  /** Nothing loaded, nothing claimed: an app given no identity says null rather than inventing one (D-308). */
  it('reports no code root, no commit and no build when it was given none', async () => {
    const body = (await (await app.request('/api/health')).json()) as Record<string, unknown>
    expect(body.code_root).toBeNull()
    expect(body.commit).toBeNull()
    expect(body.build).toBeNull()
  })

  it('reports the folder, the commit and the client build it was started with, exactly', async () => {
    const identity = { root: 'D:/hamrah-live', commit: 'c'.repeat(40), build: { commit: 'd'.repeat(40), built_at: '2026-10-08T12:00:00+03:30' } }
    const started = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, identity })
    const body = (await (await started.request('/api/health')).json()) as Record<string, unknown>
    // DEPLOY-1 (D-969): the folder the code runs from, beside the commit — both can be on one commit.
    expect({ root: body.code_root, commit: body.commit, build: body.build }).toEqual(identity)
  })
})

describe('the backup routes', () => {
  it('reports no backup before one is taken, with the journal counts still true', async () => {
    await createAccount()

    const body = (await (await app.request('/api/backups')).json()) as Record<string, unknown>
    expect(body.backup).toBeNull()
    expect(body.journal).toEqual({ accounts: 1, cards: 0, images: 0 })
  })

  it('takes a backup and then restores it over a diverged journal', async () => {
    const accountId = await createAccount()
    await post('/api/cards', { account_id: accountId, kind: 'NOTE', body: 'In the backup' })

    expect((await app.request('/api/backups', { method: 'POST' })).status).toBe(201)

    // Diverge: a card the backup knows nothing about.
    await post('/api/cards', { account_id: accountId, kind: 'NOTE', body: 'Written afterwards' })

    const preview = (await (await app.request('/api/backups')).json()) as {
      backup: { cards: number }
      journal: { cards: number }
    }
    expect(preview.backup.cards).toBe(1)
    expect(preview.journal.cards).toBe(2)

    const restored = await app.request('/api/backups/restore', { method: 'POST' })
    expect(restored.status).toBe(200)
    expect(await restored.json()).toMatchObject({
      restored: { accounts: 1, cards: 1, images: 0 },
      replaced: { accounts: 1, cards: 2, images: 0 },
    })

    const day = (await (
      await app.request(`/api/accounts/${accountId}/days/2026-09-09`)
    ).json()) as { cards: { body: string }[] }
    expect(day.cards.map((card) => card.body)).toEqual(['In the backup'])
  })

  /**
   * A refusal is a 400 with a sentence, not a 500. `BackupRefused` is what keeps that distinct
   * from a real fault — a full disk during a restore must stay loud (D-025).
   */
  it('refuses a restore with nothing to restore, as a 400 a person can read', async () => {
    const response = await app.request('/api/backups/restore', { method: 'POST' })

    expect(response.status).toBe(400)
    expect((await response.json()) as { error: string }).toEqual({
      error: 'there is no backup to restore — take one first',
    })
  })
})
