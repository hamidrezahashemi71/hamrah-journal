import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { CardImage } from '../../shared/schemas/card-image.ts'
import type { DailyBackup } from '../backup/daily.ts'
import { listFilesRecursively, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **Deleting and restoring, through the routes the page calls** (14e, D-218).
 *
 * `app.request()` runs the real handler stack, so the mounting in `app.ts`, the `onError` mapping and the automatic
 * backup's middleware are the ones that run in production. Expected balances are worked by hand beside them.
 */

let temp: TempDb
let app: ReturnType<typeof createApp>
let idCounter: number
let writes: number

const AT = '2026-09-16T21:40:00+03:30'
const DAY = '2026-09-16'

beforeEach(() => {
  temp = makeTempDb()
  idCounter = 0
  writes = 0
  const dailyBackup: DailyBackup = { afterWrite: () => { writes += 1 }, status: () => ({ failure: null }) }
  app = createApp({
    db: temp.db,
    mediaRoot: temp.mediaRoot,
    dataRoot: temp.dataRoot,
    backupsRoot: temp.backupsRoot,
    now: () => new Date(AT),
    newId: () => `00000000-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`,
    dailyBackup,
  })
})

afterEach(() => {
  temp.cleanup()
})

const send = (method: string, url: string, body?: unknown) =>
  app.request(url, {
    method,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })

async function json<T>(response: Response | Promise<Response>): Promise<T> {
  return (await (await response).json()) as T
}

async function anAccount(): Promise<string> {
  const account = await json<{ id: string }>(
    send('POST', '/api/accounts', {
      name: 'Prop challenge',
      account_type: 'PROP',
      broker: 'FTMO',
      opened_on: '2026-09-01',
      initial_balance_minor: 1_000_000,
    }),
  )
  return account.id
}

async function aCard(body: Record<string, unknown>): Promise<Card> {
  const response = await send('POST', '/api/cards', { day: DAY, ...body })
  expect(response.status, await response.clone().text()).toBe(201)
  return json<Card>(response)
}

interface DayView {
  cards: Card[]
  images: Record<string, CardImage[]>
  balances: Record<string, number>
  balance_minor: number
  day_net_minor: number
}

const readDay = (accountId: string) => json<DayView>(send('GET', `/api/accounts/${accountId}/days/${DAY}`))
const readMonth = (accountId: string) =>
  json<{ days: { day: string; count: number }[]; balance_minor: number }>(send('GET', `/api/accounts/${accountId}/months/2026-09`))

/** Let the middleware's `setImmediate` run. */
const settle = () => new Promise((resolve) => setImmediate(resolve))

describe('the balance, through the pages that show it', () => {
  /**
   *   1,000,000 opening
   *   +  25,000 -> 1,025,000
   *   -   7,550 -> 1,017,450    <- deleted, then restored
   *
   * Without it: 1,025,000, and the day's net is +25,000 instead of +17,450.
   */
  it('moves on the month, the day and the daily limit when a #result is deleted, and comes back on restore', async () => {
    const accountId = await anAccount()
    const won = await aCard({ account_id: accountId, kind: 'RESULT', profit_minor: 25_000, loss_minor: 0, occurred_at: '2026-09-16T10:00:00+03:30' })
    const lost = await aCard({ account_id: accountId, kind: 'RESULT', profit_minor: 0, loss_minor: 7_550, occurred_at: '2026-09-16T12:00:00+03:30' })

    expect((await readMonth(accountId)).balance_minor).toBe(1_017_450)
    expect((await readDay(accountId)).day_net_minor).toBe(17_450)

    const deleted = await send('DELETE', `/api/cards/${lost.id}`)
    expect(await deleted.json()).toEqual({ images: 0 })

    expect((await readMonth(accountId)).balance_minor).toBe(1_025_000)
    const without = await readDay(accountId)
    expect(without.balance_minor).toBe(1_025_000)
    expect(without.day_net_minor).toBe(25_000)
    expect(without.balances).toEqual({ [won.id]: 1_025_000 })
    expect(without.cards.map((card) => card.id)).toEqual([won.id])

    const restored = await send('POST', `/api/cards/${lost.id}/restore`)
    expect(restored.status).toBe(200)
    expect(await restored.json()).toEqual({ card: lost, tack_dropped: false }) // what the reply is since DAY-PIN-1 (D-1117)

    expect((await readMonth(accountId)).balance_minor).toBe(1_017_450)
    const back = await readDay(accountId)
    expect(back.day_net_minor).toBe(17_450)
    expect(back.balances).toEqual({ [won.id]: 1_025_000, [lost.id]: 1_017_450 })
  })
})

describe('a deleted card, everywhere else a request can reach it', () => {
  it('is a 404 to edit, to count, to add an image to, and to delete again — and restorable once', async () => {
    const accountId = await anAccount()
    const card = await aCard({ account_id: accountId, kind: 'NOTE', body: 'gone by mistake' })
    await send('DELETE', `/api/cards/${card.id}`)

    expect((await send('PATCH', `/api/cards/${card.id}`, { body: 'edited' })).status).toBe(404)
    expect((await send('GET', `/api/cards/${card.id}/counts`)).status).toBe(404)
    const form = new FormData()
    form.append('file', new File([new Uint8Array([1])], 'a.png', { type: 'image/png' }))
    expect((await app.request(`/api/cards/${card.id}/images`, { method: 'POST', body: form })).status).toBe(404)
    expect((await send('DELETE', `/api/cards/${card.id}`)).status).toBe(404)
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([])

    expect((await send('POST', `/api/cards/${card.id}/restore`)).status).toBe(200)
    expect((await send('POST', `/api/cards/${card.id}/restore`)).status).toBe(404)
    expect((await send('PATCH', `/api/cards/${card.id}`, { body: 'edited' })).status).toBe(200)
  })

  it('is listed on its own day as deleted, with the instant it was deleted', async () => {
    const accountId = await anAccount()
    const card = await aCard({ account_id: accountId, kind: 'NOTE' })
    expect(await json(send('GET', `/api/accounts/${accountId}/days/${DAY}/deleted`))).toEqual([])

    await send('DELETE', `/api/cards/${card.id}`)
    expect(await json(send('GET', `/api/accounts/${accountId}/days/${DAY}/deleted`))).toEqual([{ ...card, deleted_at: AT }])
    expect(await json(send('GET', `/api/accounts/${accountId}/days/2026-09-17/deleted`))).toEqual([])

    const unknown = await send('GET', `/api/accounts/00000000-0000-4000-8000-000000000404/days/${DAY}/deleted`)
    expect(unknown.status).toBe(404)
  })

  it('cannot have a new trade recorded from it — a 400 that says so', async () => {
    const accountId = await anAccount()
    const plan = await aCard({ account_id: accountId, kind: 'PLAN', body: 'waiting for London' })
    await send('DELETE', `/api/cards/${plan.id}`)

    const refused = await send('POST', '/api/cards', { account_id: accountId, kind: 'TRADE', from_plan_card_id: plan.id })
    expect(refused.status).toBe(400)
  })

  /** Every write here changes the journal, so each takes the day's automatic backup like any other write (D-212). */
  it('takes the automatic backup on a delete and on a restore, and not on a refused one', async () => {
    const accountId = await anAccount()
    const card = await aCard({ account_id: accountId, kind: 'NOTE' })
    await settle()
    const before = writes

    await send('DELETE', `/api/cards/${card.id}`)
    await send('POST', `/api/cards/${card.id}/restore`)
    await send('POST', `/api/cards/${card.id}/restore`)
    await settle()

    expect(writes - before).toBe(2)
  })
})

describe('the screenshots', () => {
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  )

  it('stay on disk through a delete, and come back with the card on its day', async () => {
    const accountId = await anAccount()
    const card = await aCard({ account_id: accountId, kind: 'ANALYSIS' })
    const form = new FormData()
    form.append('file', new File([new Uint8Array(PNG)], 'shot.png', { type: 'image/png' }))
    const image = await json<CardImage>(app.request(`/api/cards/${card.id}/images`, { method: 'POST', body: form }))

    expect(await json(send('DELETE', `/api/cards/${card.id}`))).toEqual({ images: 1 })
    expect(fs.readFileSync(path.join(temp.mediaRoot, image.file_path))).toEqual(PNG)
    expect((await readDay(accountId)).images).toEqual({})

    // Not even one image of a deleted card can be removed — the restore must bring back what the dialog counted.
    expect((await send('DELETE', `/api/images/${image.id}`)).status).toBe(404)
    expect(fs.existsSync(path.join(temp.mediaRoot, image.file_path))).toBe(true)

    await send('POST', `/api/cards/${card.id}/restore`)
    expect((await readDay(accountId)).images).toEqual({ [card.id]: [image] })
    const served = await send('GET', `/media/${image.file_path}`)
    expect(served.status).toBe(200)
    expect(Buffer.from(await served.arrayBuffer())).toEqual(PNG)
  })
})
