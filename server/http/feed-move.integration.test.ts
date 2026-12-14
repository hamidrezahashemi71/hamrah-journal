import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { feedThreads } from '../../shared/feed-move/order.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { FeedPlace } from '../../shared/schemas/feed-place.ts'
import { createAccount } from '../repository/accounts.ts'
import { setMovedTo } from '../repository/card-feed-place.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, getCard, listCardsByDay } from '../repository/cards.ts'
import { deleteCard, deleteCardPermanently, restoreCard } from '../repository/deleted-cards.ts'
import { addSimPlayer } from '../repository/sim-players.ts'
import { INSTANT, makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **A card moved in its day's list, through the route his drag and his «…» will call** (FEED-MOVE-1, D-1181) — and what lets the
 * place go again. Every case compares the whole rows of the journal before and after, `updated_at` among them.
 *
 * Red-proofs, each against this file alone: `HOLDS_RECORD` asked of live cards only, or of this day's; the put-back not asked the
 * refusals; the neighbours not asked; `instead_of` not compared; the place of another card not seen; `updated_at` written by the
 * move; `updateCard`'s clear dropped, done on every patch, its answer not cleared.
 */
const DAY = '2026-11-30'
let temp: TempDb
let app: ReturnType<typeof createApp>
let accountId: string
let position: number

beforeEach(() => {
  position = 0
  temp = makeTempDb()
  app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date(`${DAY}T18:00:00+03:30`), newId: () => crypto.randomUUID() })
  accountId = createAccount(temp.db, makeAccount()).id
})
afterEach(() => { temp.cleanup() })

const send = (method: string, url: string, body: unknown) => app.request(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const gap = (id: string, older: Card | null, newer: Card | null) => send('PUT', `/api/cards/${id}/moved-to`, { to: 'gap', older_id: older?.id ?? null, newer_id: newer?.id ?? null })
const back = ({ id, day, occurred_at }: Card, place: FeedPlace | null, insteadOf: FeedPlace | null) => send('PUT', `/api/cards/${id}/moved-to`, { to: 'place', place, instead_of: insteadOf, day, occurred_at })

const card = (kind: keyof typeof CARD_KINDS, time: string, more: Partial<Card> = {}): Card =>
  createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS[kind], { day: DAY, occurred_at: `${DAY}T${time}:00+03:30`, sort_index: ++position, ...more }), { by: CARD_KINDS[kind].moves === 'in-day' ? 'owner' : 'sync' })

/** Every row of the journal, whole, by the card's id. */
const rows = (): Record<string, Record<string, unknown>> => Object.fromEntries((temp.db.prepare('SELECT * FROM cards').all() as Record<string, unknown>[]).map((row) => [String(row.id), row]))
const history = (): unknown[] => temp.db.prepare('SELECT * FROM card_revisions ORDER BY id').all()
/** What differs, by card and column. */
function changed(before: ReturnType<typeof rows>): Record<string, Record<string, unknown>> {
  const differing = Object.entries(rows()).map(([id, now]) => [id, Object.fromEntries(Object.entries(now).filter(([column, value]) => value !== before[id]?.[column]))] as const)
  return Object.fromEntries(differing.filter(([, columns]) => Object.keys(columns).length > 0))
}
const drawn = (): string[] => feedThreads(listCardsByDay(temp.db, accountId, DAY), 'oldest').map(({ card: one }) => one.id)
const placeOf = (one: Card): FeedPlace | null => { const row = getCard(temp.db, one.id); return row?.moved_to_at == null || row.moved_to_index === null ? null : { at: row.moved_to_at, index: row.moved_to_index } }

/** A refusal: its code, and not one byte of the journal. */
async function refused(act: () => Response | Promise<Response>, refusal: string, why = refusal): Promise<void> {
  const [before, lines] = [rows(), history()]
  const response = await act()
  expect([response.status, await response.json()], why).toEqual([409, { error: expect.any(String) as string, refusal }])
  expect(changed(before), why).toEqual({})
  expect(history(), why).toEqual(lines)
}

/** His day of 2026-11-30: a result, two plans of one minute, and the analysis he wrote before them, timed after. */
function hisDay() {
  const result = card('RESULT', '13:14')
  const [buy, sell] = [card('PLAN', '13:16'), card('PLAN', '13:16')]
  return { result, buy, sell, analysis: card('ANALYSIS', '13:20') }
}

describe('his drop between two cards', () => {
  it('moves one card: two columns of one row, no stamp, no line of the history — and the list reads it there', async () => {
    const { result, buy, sell, analysis } = hisDay()
    const under = card('NOTE', '13:25', { attached_to_card_id: analysis.id })
    const [before, lines] = [rows(), history()]
    const response = await gap(analysis.id, buy, sell)
    const place = { at: `${DAY}T09:46:00.000Z`, index: buy.sort_index + 0.5 }
    expect([response.status, await response.json()]).toEqual([200, { card: { ...analysis, moved_to_at: place.at, moved_to_index: place.index }, was: null }])
    expect(changed(before)).toEqual({ [analysis.id]: { moved_to_at: place.at, moved_to_index: place.index } })
    expect(history()).toEqual(lines)
    expect(drawn()).toEqual([result.id, buy.id, analysis.id, under.id, sell.id])
  })

  it('goes to either end, and dropped back where its time puts it is at its own time again', async () => {
    const { result, buy, sell, analysis } = hisDay()
    expect((await gap(analysis.id, null, result)).status).toBe(200)
    expect(drawn()).toEqual([analysis.id, result.id, buy.id, sell.id])
    const first = placeOf(analysis)
    const home = await gap(analysis.id, sell, null)
    expect(await home.json()).toEqual({ card: analysis, was: first })
    expect((await gap(buy.id, analysis, null)).status).toBe(200)
    expect(drawn()).toEqual([result.id, sell.id, analysis.id, buy.id])
  })

  it('refuses what MetaTrader wrote, a nested card, and one a record hangs under — in the bin, or filed on another day', async () => {
    const { result, buy, sell, analysis } = hisDay()
    await refused(() => gap(result.id, buy, sell), 'NOT_HIS')
    const under = card('NOTE', '13:25', { attached_to_card_id: analysis.id })
    await refused(() => gap(under.id, null, result), 'NESTED')
    const trade = card('TRADE', '13:30', { attached_to_card_id: under.id })
    await refused(() => gap(analysis.id, buy, sell), 'HOLDS_RECORD')
    deleteCard(temp.db, trade.id, INSTANT)
    await refused(() => gap(analysis.id, buy, sell), 'HOLDS_RECORD', 'it comes back from the bin under the same card')
    deleteCardPermanently(temp.db, temp.mediaRoot, trade.id)
    const tomorrow = card('TRADE', '09:00', { day: '2026-12-01', occurred_at: '2026-12-01T09:00:00+03:30', attached_to_card_id: under.id })
    await refused(() => gap(analysis.id, buy, sell), 'HOLDS_RECORD', 'filed on another day')
    deleteCard(temp.db, tomorrow.id, INSTANT)
    deleteCardPermanently(temp.db, temp.mediaRoot, tomorrow.id)
    expect((await gap(analysis.id, buy, sell)).status, 'and with none, it moves').toBe(200)
  })

  it('refuses two cards that are not neighbours now; what landed elsewhere changes nothing', async () => {
    const { result, buy, sell, analysis } = hisDay()
    card('TRADE', '13:18') // MetaTrader's, recorded since the page read the day: at its own time, outside the gap he means
    const landed = card('TRADE', '13:15') // and one inside it
    await refused(() => gap(analysis.id, result, buy), 'DAY_CHANGED')
    expect((await gap(analysis.id, landed, buy)).status).toBe(200)
    const elsewhere = card('NOTE', '10:00', { day: '2026-12-01', occurred_at: '2026-12-01T10:00:00+03:30' })
    const other = createAccount(temp.db, makeAccount({ name: 'Other', mt5_account_number: 20_000_001 })).id
    const theirs = createCard(temp.db, makeCardOfKind(other, CARD_KINDS.NOTE, { day: DAY, sort_index: 1 }), BY_OWNER)
    await refused(() => gap(analysis.id, elsewhere, null), 'DAY_CHANGED', 'another day’s')
    await refused(() => gap(analysis.id, theirs, null), 'DAY_CHANGED', 'another account’s')
    deleteCard(temp.db, sell.id, INSTANT)
    await refused(() => gap(analysis.id, buy, sell), 'DAY_CHANGED', 'one in the bin')
  })

  it('what is recorded after a move lands at its own time, past the moved card or before it', async () => {
    const { result, buy, sell, analysis } = hisDay()
    await gap(analysis.id, buy, sell)
    const [late, early] = [card('TRADE', '13:17'), card('TRADE', '13:15')]
    expect(drawn()).toEqual([result.id, early.id, buy.id, analysis.id, sell.id, late.id])
  })

  it('says there is no room left, and keeps off a position a card in the bin holds', async () => {
    const { buy, sell, analysis } = hisDay()
    expect(buy.sort_index).toBe(2)
    const note = card('NOTE', '13:40')
    const at = `${DAY}T09:46:00.000Z`
    setMovedTo(temp.db, note.id, { at, index: buy.sort_index + 0.5 })
    deleteCard(temp.db, note.id, INSTANT)
    expect((await gap(analysis.id, buy, sell)).status).toBe(200)
    expect(placeOf(analysis)).toEqual({ at, index: buy.sort_index + 0.25 })
    restoreCard(temp.db, note.id)
    expect(drawn().slice(1)).toEqual([buy.id, analysis.id, note.id, sell.id])
    setMovedTo(temp.db, note.id, { at, index: 2 + 2 ** -51 }) // the plan stands at 2: this is the next number there is
    setMovedTo(temp.db, analysis.id, null)
    await refused(() => gap(analysis.id, buy, getCard(temp.db, note.id)), 'NO_ROOM')
  })

  it('404 for a card that is not there or in the bin; 400 for any other shape; a mechanical card is not his to move', async () => {
    const { buy, sell, analysis } = hisDay()
    expect((await gap('00000000-0000-4000-8000-0000000000aa', buy, sell)).status).toBe(404)
    deleteCard(temp.db, analysis.id, INSTANT)
    expect((await gap(analysis.id, buy, sell)).status).toBe(404)
    restoreCard(temp.db, analysis.id)
    const before = rows()
    const at = `${DAY}T09:46:00.000Z`
    const left = { day: DAY, occurred_at: analysis.occurred_at }
    for (const body of [
      {}, { to: 'gap' }, { to: 'gap', older_id: null, newer_id: null }, { to: 'gap', older_id: buy.id }, { to: 'gap', older_id: 'x', newer_id: null }, { to: 'gap', older_id: buy.id, newer_id: sell.id, place: null },
      { to: 'place', place: null, ...left }, { to: 'place', place: null, instead_of: null }, ...[{ at, index: 3 }, { at, index: 1e9 + 0.5 }, { at }, { at: `${DAY}T13:16:00+03:30`, index: 2.5 }, { at: 'x', index: 2.5 }, { at, index: 2.5, id: buy.id }].map((place) => ({ to: 'place', place, instead_of: null, ...left })),
    ]) expect((await send('PUT', `/api/cards/${analysis.id}/moved-to`, body)).status, JSON.stringify(body)).toBe(400)

    const twin = createAccount(temp.db, makeAccount({ name: 'Mechanical', account_type: 'SIM', mt5_account_number: 10_500_001 })).id
    addSimPlayer(temp.db, 'SIM', { account_id: twin, of_account_id: accountId, is_on: true, switched_at: INSTANT, created_at: INSTANT })
    const [plan, next] = [1, 2].map((sort_index) => createCard(temp.db, makeCardOfKind(twin, CARD_KINDS.PLAN, { day: DAY, sort_index }), { by: 'system' })) as [Card, Card]
    const answer = await gap(plan.id, next, null)
    expect([answer.status, await answer.json()]).toEqual([400, { error: expect.stringContaining('mechanical') as string }])
    expect(changed({ ...before, [plan.id]: rows()[plan.id] ?? {}, [next.id]: rows()[next.id] ?? {} })).toEqual({})
    expect(getCard(temp.db, plan.id)).toEqual(plan)
  })
})

describe('the fifteen seconds’ undo', () => {
  /** A move made, and what its answer said the card held before. */
  async function moved(one: Card, older: Card | null, newer: Card | null): Promise<{ was: FeedPlace | null; now: FeedPlace | null }> {
    const response = await gap(one.id, older, newer)
    expect(response.status).toBe(200)
    return { was: ((await response.json()) as { was: FeedPlace | null }).was, now: placeOf(one) }
  }

  it('is exact: its own time, or the place it held before', async () => {
    const { result, buy, sell, analysis } = hisDay()
    const before = rows()
    const first = await moved(analysis, buy, sell)
    const there = rows()
    const second = await moved(analysis, null, result)
    expect((await back(analysis, second.was, second.now)).status).toBe(200)
    expect(changed(there)).toEqual({})
    const answer = await back(analysis, first.was, first.now)
    expect(await answer.json()).toEqual({ card: analysis, was: first.now })
    expect(changed(before)).toEqual({})
  })

  it('is refused once the card moved again, hangs under another, or carries a record — and on a place taken since', async () => {
    const { result, buy, sell, analysis } = hisDay()
    const first = await moved(analysis, buy, sell)
    const second = await moved(analysis, null, result)
    await refused(() => back(analysis, first.was, first.now), 'DAY_CHANGED', 'another window moved it since')

    const trade = card('TRADE', '13:30')
    expect((await send('PUT', `/api/cards/${trade.id}/attachment`, { parent_id: analysis.id })).status).toBe(200)
    await refused(() => back(analysis, second.was, second.now), 'HOLDS_RECORD', 'a trade was dropped on it inside the fifteen seconds')
    await app.request(`/api/cards/${trade.id}/attachment`, { method: 'DELETE' })

    setMovedTo(temp.db, sell.id, second.was)
    await refused(() => back(analysis, second.was, second.now), 'DAY_CHANGED', 'another card stands there')
    deleteCard(temp.db, sell.id, INSTANT)
    await refused(() => back(analysis, second.was, second.now), 'DAY_CHANGED', 'and in the bin it still does')

    const note = card('NOTE', '09:00')
    setMovedTo(temp.db, analysis.id, null)
    expect((await send('PUT', `/api/cards/${analysis.id}/attachment`, { parent_id: note.id })).status).toBe(200)
    await refused(() => back(analysis, second.was, null), 'NESTED')
  })
})

describe('two undos, and what he did between', () => {
  it('the move’s never over his edit of the time or the day since, though the move had left the card no place', async () => {
    for (const body of [{ occurred_at: `${DAY}T13:00:00+03:30` }, { day: '2026-12-01' }]) {
      const note = card('NOTE', '12:00')
      const was = { at: `${DAY}T03:00:00.000Z`, index: 2.5 }
      setMovedTo(temp.db, note.id, null) // as a drop back home leaves it
      expect((await send('PATCH', `/api/cards/${note.id}`, body)).status).toBe(200)
      await refused(() => back(note, was, null), 'DAY_CHANGED', JSON.stringify(body))
    }
  })

  it('the detach’s never takes a trade past a newer one, under a card he moved in between — nor a note that carries one, in the bin', async () => {
    const [note, carrier] = [card('NOTE', '10:00'), card('NOTE', '10:03', { body: 'carries one' })]
    const [first, binned] = [card('TRADE', '10:05', { attached_to_card_id: note.id }), card('TRADE', '10:06', { attached_to_card_id: carrier.id })]
    const second = card('TRADE', '10:10')
    deleteCard(temp.db, binned.id, INSTANT)
    const plain = card('NOTE', '10:04', { attached_to_card_id: note.id })
    expect((await send('PUT', `/api/cards/${carrier.id}/attachment`, { parent_id: note.id })).status).toBe(200)
    for (const one of [first, carrier, plain]) expect((await app.request(`/api/cards/${one.id}/attachment`, { method: 'DELETE' })).status).toBe(200)
    expect((await gap(note.id, second, null)).status).toBe(200)
    const undo = (one: Card) => send('PUT', `/api/cards/${one.id}/attachment`, { parent_id: note.id, undo: true })
    await refused(() => undo(first), 'NOT_ABOVE')
    await refused(() => undo(carrier), 'NOT_ABOVE', 'the trade in the bin under it counts')
    expect((await undo(plain)).status, 'his own card goes back, wherever its parent stands').toBe(200)
    expect(drawn()).toEqual([carrier.id, first.id, second.id, note.id, plain.id])
  })

  it('nor when the move let a place go: the note stood above the trade by it alone', async () => {
    const [first, second, note] = [card('TRADE', '10:00'), card('TRADE', '10:30'), card('NOTE', '11:00')]
    expect((await gap(note.id, null, first)).status).toBe(200)
    expect((await send('PUT', `/api/cards/${first.id}/attachment`, { parent_id: note.id })).status).toBe(200)
    expect((await app.request(`/api/cards/${first.id}/attachment`, { method: 'DELETE' })).status).toBe(200)
    expect((await gap(note.id, second, null)).status).toBe(200)
    expect(placeOf(note), 'home again').toBeNull()
    await refused(() => send('PUT', `/api/cards/${first.id}/attachment`, { parent_id: note.id, undo: true }), 'NOT_ABOVE')
  })
})

describe('what lets a place go, and what does not', () => {
  const PLACE = { moved_to_at: `${DAY}T09:46:00.000Z`, moved_to_index: 2.5 }
  const there = (one: Card): void => { expect(getCard(temp.db, one.id)).toMatchObject(PLACE) }
  function movedNote(): Card {
    const note = card('NOTE', '13:20', { body: 'Held my nerve.' })
    setMovedTo(temp.db, note.id, { at: PLACE.moved_to_at, index: PLACE.moved_to_index })
    return note
  }
  const patch = async (id: string, body: unknown): Promise<unknown> => { const response = await send('PATCH', `/api/cards/${id}`, body); expect(response.status, await response.clone().text()).toBe(200); return response.json() }

  it('his own edit of its time, or of its day — and the answer says so, as the row does', async () => {
    for (const body of [{ occurred_at: `${DAY}T11:00:00+03:30` }, { day: '2026-12-01' }]) {
      const note = movedNote()
      expect(await patch(note.id, body)).toMatchObject({ ...body, moved_to_at: null, moved_to_index: null })
      expect(getCard(temp.db, note.id)).toMatchObject({ ...body, moved_to_at: null, moved_to_index: null })
    }
  })

  it('not its words, an autosave, or the same time sent again in either spelling', async () => {
    const note = movedNote()
    await patch(note.id, { body: 'Other words.' })
    await patch(note.id, { occurred_at: note.occurred_at, day: DAY })
    await patch(note.id, { occurred_at: new Date(Date.parse(note.occurred_at)).toISOString() })
    there(note)
    const text = { body: 'Other words.', body_marks: getCard(temp.db, note.id)?.body_marks ?? null, body_blocks: getCard(temp.db, note.id)?.body_blocks ?? null }
    const saved = await send('PUT', `/api/cards/${note.id}/autosave`, { ...text, body: 'Typed on.', expected: text })
    expect(saved.status, await saved.clone().text()).toBe(200)
    there(note)
  })

  it('not the bin, an attach, a detach — nor the end of the card it was put beside', async () => {
    const { buy, sell, analysis } = hisDay()
    await gap(analysis.id, buy, sell)
    const place = placeOf(analysis)
    deleteCard(temp.db, analysis.id, INSTANT)
    restoreCard(temp.db, analysis.id)
    expect((await send('PUT', `/api/cards/${analysis.id}/attachment`, { parent_id: buy.id })).status).toBe(200)
    expect((await app.request(`/api/cards/${analysis.id}/attachment`, { method: 'DELETE' })).status).toBe(200)
    const before = rows()
    deleteCard(temp.db, buy.id, INSTANT)
    deleteCardPermanently(temp.db, temp.mediaRoot, buy.id)
    expect(changed(before)).toEqual({})
    expect(placeOf(analysis)).toEqual(place)
  })
})
