import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { listAllCards } from '../repository/cards.ts'
import { listFilesRecursively, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **A #live goes to the bin with its trade, and comes back with it** (LIVE-1; rule 5: deleted "so it can be restored
 * whole") — and the trade's permanent delete takes it, its own screenshots' files included, with every dialog saying so
 * (rule 6). Through the routes the card, the bin and the day's «حذف همه» call. Red-proofs, each against this file alone:
 * the #live clause dropped from `visible()` (the bin case red); `liveImagePaths` dropped (the files case red);
 * `live_elsewhere` dropped (the day count red).
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
let ids: number
let clock: Date

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  clock = new Date('2026-11-02T14:21:00+03:30')
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot,
    now: () => clock,
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
  })
})

afterEach(() => { temp.cleanup() })

const send = (method: string, url: string, body?: unknown) =>
  app.request(url, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
const json = async <T,>(response: Response | Promise<Response>): Promise<T> => (await (await response).json()) as T

async function openTradeWithItsLive(): Promise<{ accountId: string; trade: Card; live: Card }> {
  const account = await json<{ id: string }>(send('POST', '/api/accounts', { name: 'Alpari-25K', account_type: 'PROP', broker: 'Alpari', opened_on: '2026-10-01', initial_balance_minor: 2_500_000 }))
  const trade = await json<Card>(send('POST', '/api/cards', { account_id: account.id, kind: 'TRADE', mt5_ticket: 'DEAL:3001', day: '2026-11-02', occurred_at: '2026-11-02T13:30:00+03:30', body: 'Long.' }))
  expect((await send('PATCH', `/api/cards/${trade.id}`, { body: 'Long.\nHigher low.' })).status).toBe(200)
  const live = listAllCards(temp.db).find((one) => one.live_of_card_id === trade.id)
  if (live === undefined) throw new Error('no #live was filed')
  // His own screenshot on the #live itself (D-360: images on every kind) — a file the trade's destruction must take too.
  const form = new FormData()
  form.append('file', new File([new Uint8Array(PNG)], 'later.png', { type: 'image/png' }))
  expect((await app.request(`/api/cards/${live.id}/images`, { method: 'POST', body: form })).status).toBe(201)
  return { accountId: account.id, trade, live }
}

const dayIds = async (accountId: string, day = '2026-11-02') => (await json<{ cards: Card[] }>(send('GET', `/api/accounts/${accountId}/days/${day}`))).cards.map((one) => one.id)

describe('a #live and the bin', () => {
  it('leaves the day with its trade, is no card of the bin of its own, and comes back whole with the trade', async () => {
    const { accountId, trade, live } = await openTradeWithItsLive()
    expect(await dayIds(accountId)).toEqual([trade.id, live.id])

    expect((await send('DELETE', `/api/cards/${trade.id}`)).status).toBe(200)
    expect(await dayIds(accountId)).toEqual([])
    expect((await json<Card[]>(send('GET', `/api/accounts/${accountId}/days/2026-11-02/deleted`))).map((one) => one.id)).toEqual([trade.id])

    expect((await send('POST', `/api/cards/${trade.id}/restore`)).status).toBe(200)
    expect(await dayIds(accountId)).toEqual([trade.id, live.id])
  })

  it('goes with the trade’s permanent delete — the dialog counting it — and its own screenshot’s files with it', async () => {
    const { trade, live } = await openTradeWithItsLive()
    expect(listFilesRecursively(temp.mediaRoot).length).toBeGreaterThan(0)
    expect((await send('DELETE', `/api/cards/${trade.id}`)).status).toBe(200)
    // The trade has no screenshot; its #live has one — the files the delete removes, counted (rule 6; M2).
    expect(await json<{ moments: number; images: number }>(send('GET', `/api/cards/${trade.id}/permanent-counts`))).toMatchObject({ moments: 1, images: 1 })

    expect((await send('DELETE', `/api/cards/${trade.id}/permanent`)).status).toBe(200)

    expect(listAllCards(temp.db).map((one) => one.id)).not.toContain(live.id)
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('counts, in a day’s «delete all», a #live of its trade filed on another day — an overnight position annotated next morning', async () => {
    const { accountId } = await openTradeWithItsLive()
    clock = new Date('2026-11-03T09:05:00+03:30')
    const trade = (await json<{ cards: Card[] }>(send('GET', `/api/accounts/${accountId}/days/2026-11-02`))).cards[0]
    expect((await send('PATCH', `/api/cards/${trade?.id ?? ''}`, { body: 'Long.\nHigher low.\nHeld overnight.' })).status).toBe(200)
    const [overnight] = await dayIds(accountId, '2026-11-03')
    const form = new FormData()
    form.append('file', new File([new Uint8Array(PNG)], 'morning.png', { type: 'image/png' }))
    expect((await app.request(`/api/cards/${overnight ?? ''}/images`, { method: 'POST', body: form })).status).toBe(201)

    // The day's own images (its #live's screenshot) and the overnight #live's, which its trade's destruction takes too.
    expect(await json<{ images: number; live_elsewhere: number }>(send('GET', `/api/accounts/${accountId}/days/2026-11-02/delete-counts`))).toMatchObject({ images: 2, live_elsewhere: 1 })
  })
})
