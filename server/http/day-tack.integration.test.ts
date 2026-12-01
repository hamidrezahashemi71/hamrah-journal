import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { UpdateCardInputSchema } from '../../shared/schemas/card-input.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard, listAllCards, updateCard, type CardUpdate } from '../repository/cards.ts'
import { addSimPlayer } from '../repository/sim-players.ts'
import { INSTANT, makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import { restoreFromBin, tackCard } from './day-tack.ts'

/**
 * **Up to two cards «سنجاق» at the top of their day, through the real routes** (DAY-PIN-1, 0087, D-1117; his rulings of
 * 2026-11-23 14:46): tack order, the refusal of a third naming the two, the place a binned card frees, the place it takes back,
 * the day a card moves to, and what never carries a tack. The table's own hold is `migrate-day-tack.integration.test.ts`.
 *
 * Red-proofs, each against this file alone: no renumber (the new tack drawn first); the two renumbering UPDATEs swapped (a raw
 * UNIQUE); the refusal's two in the wrong order; a hidden holder let go by every tack and restore, and by none; held places read
 * through `visible('live')`, and written through it; a card already tacked written again; the un-delete that keeps the row's
 * place (a raw UNIQUE); the restore that always drops, that never says so, that reads the places before it; the day move's
 * clear put after `updateCard`'s UPDATE, left out, made on every edit, or left out of what the save answers; the column taken
 * out of `NEVER_UPDATED`; either sequence without its transaction, or without the throw of a place that was not written.
 * Equivalent, said: `heldTacks`' ORDER BY (the rule sorts), and `createCardNow`'s spelled null while the create's schema omits it.
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
let ids: number

const DAY = '2026-11-23'
const NEXT = '2026-11-24'

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot,
    now: () => new Date('2026-11-23T16:00:00+03:30'),
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
  })
})

afterEach(() => { temp.cleanup() })

const send = (method: string, url: string, body?: unknown) =>
  app.request(url, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })

const account = (name = 'Alpari-25K'): string => createAccount(temp.db, makeAccount({ name })).id

async function card(accountId: string, time: string, more: Record<string, unknown> = {}): Promise<Card> {
  const day = (more.day as string | undefined) ?? DAY
  const response = await send('POST', '/api/cards', { account_id: accountId, kind: 'NOTE', day, occurred_at: `${day}T${time}:00+03:30`, body: time, ...more })
  expect(response.status, await response.clone().text()).toBe(201)
  return (await response.json()) as Card
}

const put = (id: string, tacked: boolean) => send('PUT', `/api/cards/${id}/day-tack`, { tacked })
async function tack(id: string): Promise<unknown> {
  const response = await put(id, true)
  expect(response.status, await response.clone().text()).toBe(200)
  return response.json()
}
const bin = async (id: string): Promise<void> => { expect((await send('DELETE', `/api/cards/${id}`)).status).toBe(200) }
async function restore(id: string): Promise<{ card: Card; tack_dropped: boolean }> {
  const response = await send('POST', `/api/cards/${id}/restore`)
  expect(response.status, await response.clone().text()).toBe(200)
  return (await response.json()) as { card: Card; tack_dropped: boolean }
}
const placeOf = (id: string): number | null => (temp.db.prepare('SELECT day_tack FROM cards WHERE id = ?').get(id) as { day_tack: number | null }).day_tack
/** A day's tacked cards as the page reads them, in place order. */
async function topOf(accountId: string, day = DAY): Promise<string[]> {
  const read = (await (await app.request(`/api/accounts/${accountId}/days/${day}`)).json()) as { cards: Card[] }
  return read.cards.filter((one) => one.day_tack !== null).sort((a, b) => (a.day_tack ?? 0) - (b.day_tack ?? 0)).map((one) => one.id)
}
/** Every card and every line of every history — what "nothing written" is judged by. */
const everything = () => ({ cards: listAllCards(temp.db), revisions: temp.db.prepare('SELECT * FROM card_revisions ORDER BY id').all() })

/** Every row this connection ever wrote: a write of the value a row already holds counts too. */
const totalChanges = (): number => (temp.db.prepare('SELECT total_changes() AS n').get() as { n: number }).n

/** An open trade and a moment of it (LIVE-1): while the trade is in the bin, the #live is on no page and in no read. */
function tradeWithLive(accountId: string): { trade: Card; live: Card } {
  const trade = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.TRADE, { day: DAY, occurred_at: `${DAY}T10:00:00+03:30` }), { by: 'owner' })
  const live = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.LIVE, { day: DAY, occurred_at: `${DAY}T10:05:00+03:30`, live_of_card_id: trade.id, attached_to_card_id: trade.id }), { by: 'system' })
  return { trade, live }
}

describe('a tack', () => {
  it('takes the day’s first place, then its second — and is no card edit: no updated_at, no line of a history', async () => {
    const id = account()
    const [a, b] = [await card(id, '10:00'), await card(id, '11:00')]
    const before = everything()
    expect(await tack(b.id)).toEqual({ day_tack: 1 })
    expect(await tack(a.id)).toEqual({ day_tack: 2 })
    expect(await topOf(id)).toEqual([b.id, a.id])
    expect(everything()).toEqual({ ...before, cards: before.cards.map((one) => ({ ...one, day_tack: one.id === b.id ? 1 : 2 })) })
  })

  it('a third is refused, naming the two in their order, and nothing is written', async () => {
    const id = account()
    const [a, b, c] = [await card(id, '10:42', { kind: 'PLAN' }), await card(id, '11:05', { kind: 'ANALYSIS' }), await card(id, '12:00')]
    await tack(b.id)
    await tack(a.id)
    const before = everything()
    const response = await put(c.id, true)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({
      error: expect.any(String) as string,
      held: [
        { id: b.id, occurred_at: b.occurred_at, kind: 'ANALYSIS', ref: b.ref },
        { id: a.id, occurred_at: a.occurred_at, kind: 'PLAN', ref: a.ref },
      ],
    })
    expect(everything()).toEqual(before)
  })

  it('of a card already tacked answers its place, and nothing is written', async () => {
    const id = account()
    const [a, b] = [await card(id, '10:00'), await card(id, '11:00')]
    await tack(a.id)
    await tack(b.id)
    const [before, changes] = [everything(), totalChanges()]
    expect(await tack(b.id)).toEqual({ day_tack: 2 })
    expect(await tack(a.id)).toEqual({ day_tack: 1 })
    expect([everything(), totalChanges()]).toEqual([before, changes])
  })

  it('let go leaves the other where it is, and the next tack goes after it — tack order', async () => {
    const id = account()
    const [a, b, c] = [await card(id, '10:00'), await card(id, '11:00'), await card(id, '12:00')]
    await tack(a.id)
    await tack(b.id)
    expect(await (await put(a.id, false)).json()).toEqual({ day_tack: null })
    expect([placeOf(a.id), placeOf(b.id)]).toEqual([null, 2])
    expect(await tack(c.id)).toEqual({ day_tack: 2 })
    expect(await topOf(id)).toEqual([b.id, c.id])
    expect([placeOf(b.id), placeOf(c.id)]).toEqual([1, 2])
  })

  it('is the day’s and the account’s: two days and two accounts hold two each', async () => {
    const [one, other] = [account(), account('WSF')]
    for (const [id, day] of [[one, DAY], [one, NEXT], [other, DAY]] as const) {
      for (const time of ['10:00', '11:00']) await tack((await card(id, time, { day })).id)
    }
    expect([(await topOf(one)).length, (await topOf(one, NEXT)).length, (await topOf(other)).length]).toEqual([2, 2, 2])
  })

  it('may be any card’s: one drawn under another, and a moment of a trade', async () => {
    const id = account()
    const trade = await card(id, '10:00', { kind: 'TRADE' })
    const child = await card(id, '11:00', { under_card_id: trade.id })
    expect(child.attached_to_card_id).toBe(trade.id)
    expect(await tack(child.id)).toEqual({ day_tack: 1 })
    const { live } = tradeWithLive(id)
    expect(await tack(live.id)).toEqual({ day_tack: 2 })
  })

  it('is no column a patch can write, whatever the caller: a forged one changes neither the row nor the reply', async () => {
    const id = account()
    const a = await card(id, '10:00')
    await tack(a.id)
    const patched = updateCard(temp.db, a.id, { body: 'again', day_tack: 2 } as unknown as CardUpdate, INSTANT, { by: 'owner' })
    expect([patched?.day_tack, placeOf(a.id)]).toEqual([1, 1])
    updateCard(temp.db, a.id, { day_tack: null } as unknown as CardUpdate, INSTANT, { by: 'owner' })
    expect(placeOf(a.id)).toBe(1)
  })

  it('is in no card save, and not on a card in the bin, a missing one or the mechanical player’s', async () => {
    const id = account()
    const a = await card(id, '10:00')
    expect((await send('PATCH', `/api/cards/${a.id}`, { day_tack: 1 })).status).toBe(400)
    expect((await send('POST', '/api/cards', { account_id: id, kind: 'NOTE', body: 'x', day_tack: 1 })).status).toBe(400)
    expect(UpdateCardInputSchema.safeParse({ day_tack: 1 }).success).toBe(false)
    expect((await send('PUT', `/api/cards/${a.id}/day-tack`, { tacked: 1 })).status).toBe(400)
    await bin(a.id)
    for (const tacked of [true, false]) {
      expect((await put(a.id, tacked)).status).toBe(404)
      expect((await put('00000000-0000-4000-8000-999999999999', tacked)).status).toBe(404)
    }
    const twin = account('Mechanical')
    const his = await card(twin, '10:00')
    addSimPlayer(temp.db, 'SIM', { account_id: twin, of_account_id: id, is_on: true, switched_at: INSTANT, created_at: INSTANT })
    for (const tacked of [true, false]) expect((await put(his.id, tacked)).status).toBe(400)
    expect(placeOf(his.id)).toBeNull()
  })

  it('is never made with a card: the repository refuses a new one that carries it (a restore’s alone may)', () => {
    const id = account()
    expect(() => createCard(temp.db, makeCardOfKind(id, CARD_KINDS.NOTE, { day: DAY, day_tack: 1 }), { by: 'owner' })).toThrow(/tacked by its own press/)
    expect(listAllCards(temp.db)).toEqual([])
  })

  it('is not carried by a copy — on its own day, where one place is free', async () => {
    const id = account()
    const note = await card(id, '10:00')
    await tack(note.id)
    expect((await send('POST', `/api/cards/${note.id}/copy`, { account_id: id, day: DAY })).status).toBe(201)
    expect(listAllCards(temp.db).map((one) => one.day_tack).sort()).toEqual([1, null].sort())
  })
})

describe('the bin', () => {
  it('frees the place at once and keeps the row’s own; the undo puts it back where it stood', async () => {
    const id = account()
    const [a, b] = [await card(id, '10:00'), await card(id, '11:00')]
    await tack(a.id)
    await tack(b.id)
    await bin(a.id)
    expect([await topOf(id), placeOf(a.id)]).toEqual([[b.id], 1])
    const back = await restore(a.id)
    expect(back).toEqual({ card: expect.objectContaining({ id: a.id, day_tack: 1, deleted_at: null, updated_at: a.updated_at }) as Card, tack_dropped: false })
    expect(await topOf(id)).toEqual([a.id, b.id])
  })

  it('its own place taken by the one card that stands there, at 1: it takes 2', async () => {
    const id = account()
    const [a, c] = [await card(id, '10:00'), await card(id, '12:00')]
    await tack(a.id) // 1
    await bin(a.id)
    await tack(c.id) // takes 1
    expect(await restore(a.id)).toMatchObject({ card: { day_tack: 2 }, tack_dropped: false })
    expect([placeOf(c.id), placeOf(a.id)]).toEqual([1, 2])
  })

  it('its own place taken by the one card that stands there, at 2: that card steps to 1 and it takes 2', async () => {
    const id = account()
    const [a, b, c] = [await card(id, '10:00'), await card(id, '11:00'), await card(id, '12:00')]
    await tack(a.id)
    await tack(b.id)
    await bin(b.id) // at 2
    await tack(c.id) // takes 2
    await put(a.id, false) // c alone, at 2
    expect(await restore(b.id)).toMatchObject({ card: { day_tack: 2 }, tack_dropped: false })
    expect(await topOf(id)).toEqual([c.id, b.id])
  })

  it('two others hold both: back untacked, and the reply says so', async () => {
    const id = account()
    const cards = [await card(id, '10:00'), await card(id, '11:00'), await card(id, '12:00')] as const
    await tack(cards[0].id)
    await bin(cards[0].id)
    await tack(cards[1].id)
    await tack(cards[2].id)
    expect(await restore(cards[0].id)).toMatchObject({ card: { id: cards[0].id, day_tack: null, deleted_at: null }, tack_dropped: true })
    expect(await topOf(id)).toEqual([cards[1].id, cards[2].id])
    // A second trip through the bin has nothing to lose.
    await bin(cards[0].id)
    expect((await restore(cards[0].id)).tack_dropped).toBe(false)
  })

  it('a card that was not tacked says nothing of a tack', async () => {
    const id = account()
    const a = await card(id, '10:00')
    await bin(a.id)
    expect(await restore(a.id)).toMatchObject({ card: { id: a.id, day_tack: null }, tack_dropped: false })
    expect((await send('POST', `/api/cards/${a.id}/restore`)).status).toBe(404)
  })

  it.each([['in order', false], ['the other way', true]] as const)('a day’s «delete all» undone %s brings both back where they stood — a trade and its moment too', async (_name, reversed) => {
    const id = account()
    const { trade, live } = tradeWithLive(id)
    await tack(trade.id)
    await tack(live.id)
    expect((await send('DELETE', `/api/accounts/${id}/days/${DAY}/cards`, { ids: [trade.id, live.id] })).status).toBe(200)
    expect(await topOf(id)).toEqual([])
    for (const one of reversed ? [live, trade] : [trade, live]) expect((await restore(one.id)).tack_dropped).toBe(false)
    expect(await topOf(id)).toEqual([trade.id, live.id])
  })

  it('a permanent delete takes the tack with the row', async () => {
    const id = account()
    const [a, b] = [await card(id, '10:00'), await card(id, '11:00')]
    await tack(a.id)
    await bin(a.id)
    expect((await send('DELETE', `/api/cards/${a.id}/permanent`)).status).toBe(200)
    expect(await tack(b.id)).toEqual({ day_tack: 1 })
  })

  it('a card that is not in it is not restored, and keeps its place', async () => {
    const id = account()
    const a = await card(id, '10:00')
    await tack(a.id)
    expect((await send('POST', `/api/cards/${a.id}/restore`)).status).toBe(404)
    expect(placeOf(a.id)).toBe(1)
  })

  /** A place write the table takes no row for — `write`'s throw, and the whole sequence undone with it (data-integrity-reviewer M4). */
  const ignorePlaceOf = (id: string): void => {
    temp.db.exec(`CREATE TEMP TRIGGER ign BEFORE UPDATE OF day_tack ON cards WHEN NEW.id = '${id}' AND NEW.day_tack IS NOT NULL BEGIN SELECT RAISE(IGNORE); END`)
  }

  it('a restore whose place is not written throws, and the card is still in the bin with its own', async () => {
    const id = account()
    const a = await card(id, '10:00')
    await tack(a.id)
    await bin(a.id)
    const before = everything()
    ignorePlaceOf(a.id)
    expect(() => restoreFromBin(temp.db, a.id)).toThrow(/did not take place 1/)
    expect(everything()).toEqual(before)
  })

  it('a tack whose place is not written throws, and the card it would have renumbered stands where it stood', async () => {
    const id = account()
    const [a, b, c] = [await card(id, '10:00'), await card(id, '11:00'), await card(id, '12:00')]
    await tack(a.id)
    await tack(b.id)
    await put(a.id, false) // b alone, at 2
    const before = everything()
    ignorePlaceOf(c.id)
    expect(() => tackCard(temp.db, c.id)).toThrow(/did not take place 2/)
    expect(everything()).toEqual(before)
  })
})

describe('a #live whose trade is in the bin — on no page, its place still held by the index', () => {
  it('keeps its place while the other is free, whoever is tacked: its trade’s undo brings it back where it stood', async () => {
    const id = account()
    const { trade, live } = tradeWithLive(id)
    const a = await card(id, '11:00')
    await tack(live.id)
    await bin(trade.id)
    expect(await topOf(id)).toEqual([])
    expect(await tack(a.id)).toEqual({ day_tack: 2 })
    expect((await restore(trade.id)).tack_dropped).toBe(false)
    expect(await topOf(id)).toEqual([live.id, a.id])
  })

  it('gives way to a tack when both places are held, and comes back untacked with its trade — never a refused third', async () => {
    const id = account()
    const { trade, live } = tradeWithLive(id)
    const [a, b, c] = [await card(id, '11:00'), await card(id, '12:00'), await card(id, '13:00')]
    await tack(live.id)
    await tack(a.id)
    await bin(trade.id)
    expect(await topOf(id)).toEqual([a.id])
    expect(await tack(b.id)).toEqual({ day_tack: 2 })
    expect(await topOf(id)).toEqual([a.id, b.id])
    expect((await put(c.id, true)).status).toBe(409)
    expect((await restore(trade.id)).tack_dropped).toBe(false)
    expect(await topOf(id)).toEqual([a.id, b.id])
    expect(placeOf(live.id)).toBeNull()
  })

  it('a trade and its moment, both tacked, come back together', async () => {
    const id = account()
    const { trade, live } = tradeWithLive(id)
    await tack(trade.id)
    await tack(live.id)
    await bin(trade.id)
    expect(await topOf(id)).toEqual([])
    expect(await restore(trade.id)).toMatchObject({ card: { day_tack: 1 }, tack_dropped: false })
    expect(await topOf(id)).toEqual([trade.id, live.id])
  })

  it('and when another was tacked meanwhile, the trade’s own moment is one of the two that hold both: it says so', async () => {
    const id = account()
    const { trade, live } = tradeWithLive(id)
    const a = await card(id, '11:00')
    await tack(trade.id)
    await tack(live.id)
    await bin(trade.id)
    await tack(a.id)
    expect(await restore(trade.id)).toMatchObject({ card: { day_tack: null }, tack_dropped: true })
    expect(await topOf(id)).toEqual([live.id, a.id])
  })

  it('two moments of one trade, both tacked: a tack lets one go, never both — the other comes back with the trade', async () => {
    const id = account()
    const { trade, live } = tradeWithLive(id)
    const second = createCard(temp.db, makeCardOfKind(id, CARD_KINDS.LIVE, { day: DAY, occurred_at: `${DAY}T10:06:00+03:30`, live_of_card_id: trade.id, attached_to_card_id: trade.id }), { by: 'system' })
    const a = await card(id, '11:00')
    await tack(live.id)
    await tack(second.id)
    await bin(trade.id)
    expect(await tack(a.id)).toEqual({ day_tack: 2 })
    await restore(trade.id)
    expect(await topOf(id)).toEqual([live.id, a.id])
  })

  it('goes with its trade for good, and its place with it', async () => {
    const id = account()
    const { trade, live } = tradeWithLive(id)
    const [a, b] = [await card(id, '11:00'), await card(id, '12:00')]
    await tack(live.id)
    await bin(trade.id)
    expect((await send('DELETE', `/api/cards/${trade.id}/permanent`)).status).toBe(200)
    expect(await tack(a.id)).toEqual({ day_tack: 1 })
    expect(await tack(b.id)).toEqual({ day_tack: 2 })
  })

  it('does not stop the other from being let go', async () => {
    const id = account()
    const { trade, live } = tradeWithLive(id)
    const a = await card(id, '11:00')
    await tack(live.id)
    await tack(a.id)
    await bin(trade.id)
    expect(await (await put(a.id, false)).json()).toEqual({ day_tack: null })
    expect([await topOf(id), placeOf(live.id)]).toEqual([[], 1])
  })

  it('is left alone by a restore that finds a place free — its own, or the other', async () => {
    const id = account()
    const { trade, live } = tradeWithLive(id)
    const a = await card(id, '11:00')
    await tack(a.id) // 1
    await tack(live.id) // 2
    await bin(trade.id)
    await bin(a.id)
    expect(await restore(a.id)).toMatchObject({ card: { day_tack: 1 }, tack_dropped: false })
    expect(placeOf(live.id)).toBe(2)

    // Its place taken by the hidden one, the other free: it stands there, and the trade's undo loses nothing.
    await bin(a.id)
    temp.db.prepare('UPDATE cards SET day_tack = 1 WHERE id = ?').run(live.id)
    expect(await restore(a.id)).toMatchObject({ card: { day_tack: 2 }, tack_dropped: false })
    await restore(trade.id)
    expect(await topOf(id)).toEqual([live.id, a.id])
  })

  it('gives way to a restore when both places are held: back tacked, never said to be dropped', async () => {
    const id = account()
    const { trade, live } = tradeWithLive(id)
    const [a, b] = [await card(id, '11:00'), await card(id, '12:00')]
    await tack(a.id) // 1
    await tack(live.id) // 2
    await bin(a.id)
    await tack(b.id) // the #live, shown, steps to 1
    expect([placeOf(live.id), placeOf(b.id)]).toEqual([1, 2])
    await bin(trade.id)
    expect(await restore(a.id)).toMatchObject({ card: { day_tack: 1 }, tack_dropped: false })
    expect([placeOf(live.id), await topOf(id)]).toEqual([null, [a.id, b.id]])
  })

  it('taken back alone from the bin while its trade is still there keeps its place, unseen', async () => {
    const id = account()
    const { trade, live } = tradeWithLive(id)
    await tack(live.id)
    await bin(live.id)
    await bin(trade.id)
    expect(await restore(live.id)).toMatchObject({ card: { id: live.id, day_tack: 1 }, tack_dropped: false })
    expect([placeOf(live.id), await topOf(id)]).toEqual([1, []])
    await restore(trade.id)
    expect(await topOf(id)).toEqual([live.id])
  })
})

describe('a move to another day', () => {
  it('whose same place is held: the card is moved and untacked, the other day’s untouched', async () => {
    const id = account()
    const [here, there] = [await card(id, '10:00'), await card(id, '10:00', { day: NEXT })]
    await tack(here.id)
    await tack(there.id)
    const response = await send('PATCH', `/api/cards/${here.id}`, { day: NEXT })
    expect(response.status, await response.clone().text()).toBe(200)
    expect((await response.json()) as Card).toMatchObject({ day: NEXT, day_tack: null })
    expect([placeOf(here.id), await topOf(id), await topOf(id, NEXT)]).toEqual([null, [], [there.id]])
  })

  it('whose place is free: untacked too — the tack is its day’s', async () => {
    const id = account()
    const a = await card(id, '10:00')
    await tack(a.id)
    expect((await send('PATCH', `/api/cards/${a.id}`, { day: NEXT })).status).toBe(200)
    expect([placeOf(a.id), await topOf(id, NEXT)]).toEqual([null, []])
  })

  it('an edit that keeps the day keeps the tack — its words, its time, the day sent as it is', async () => {
    const id = account()
    const a = await card(id, '10:00')
    await tack(a.id)
    const response = await send('PATCH', `/api/cards/${a.id}`, { body: 'again', day: DAY, occurred_at: `${DAY}T10:30:00+03:30` })
    expect((await response.json()) as Card).toMatchObject({ body: 'again', day_tack: 1 })
    expect(await topOf(id)).toEqual([a.id])
  })
})
