import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { CardImage } from '../../shared/schemas/card-image.ts'
import type { DailyBackup } from '../backup/daily.ts'
import { listFilesRecursively, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **A permanent delete, through the routes the deleted-cards view calls** (14g, D-224) — the real handler stack, so
 * the mounting, the 404s and the automatic backup's middleware are the ones that run in production.
 */

let temp: TempDb
let app: ReturnType<typeof createApp>
let idCounter: number
let writes: number

const AT = '2026-09-17T09:15:00+03:30'
const DAY = '2026-09-17'
const MISSING = '00000000-0000-4000-8000-000000000404'
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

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

async function anImage(cardId: string): Promise<CardImage> {
  const form = new FormData()
  form.append('file', new File([new Uint8Array(PNG)], 'shot.png', { type: 'image/png' }))
  return json<CardImage>(app.request(`/api/cards/${cardId}/images`, { method: 'POST', body: form }))
}

const settle = () => new Promise((resolve) => setImmediate(resolve))

describe('two steps, never one', () => {
  it('is a 404 for a live card and a missing one — both the counts and the delete', async () => {
    const accountId = await anAccount()
    const card = await aCard({ account_id: accountId, kind: 'NOTE' })
    await anImage(card.id)
    const files = listFilesRecursively(temp.mediaRoot)
    expect(files.length).toBeGreaterThan(0)

    for (const id of [card.id, MISSING]) {
      expect((await send('GET', `/api/cards/${id}/permanent-counts`)).status).toBe(404)
      expect((await send('DELETE', `/api/cards/${id}/permanent`)).status).toBe(404)
    }
    expect((await send('GET', `/api/cards/${card.id}/counts`)).status).toBe(200)
    expect(listFilesRecursively(temp.mediaRoot)).toEqual(files)
  })

  it('states the true counts, destroys the card and its files, and is a 404 after', async () => {
    const accountId = await anAccount()
    const card = await aCard({ account_id: accountId, kind: 'ANALYSIS' })
    await anImage(card.id)
    await anImage(card.id)
    await send('DELETE', `/api/cards/${card.id}`)

    expect(await json(send('GET', `/api/cards/${card.id}/permanent-counts`))).toEqual({
      images: 2,
      linked: { live: 0, deleted: 0 },
      backups: { holding: 0, kept: 7, oldest: null },
    })

    const removed = await send('DELETE', `/api/cards/${card.id}/permanent`)
    expect(removed.status).toBe(200)
    expect(await removed.json()).toEqual({ images: 2 })
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([])
    expect(await json(send('GET', `/api/accounts/${accountId}/days/${DAY}/deleted`))).toEqual([])
    expect((await send('POST', `/api/cards/${card.id}/restore`)).status).toBe(404)
    expect((await send('DELETE', `/api/cards/${card.id}/permanent`)).status).toBe(404)
  })

  it('counts the trade recorded from a plan, and the backups that hold the plan', async () => {
    const accountId = await anAccount()
    const plan = await aCard({ account_id: accountId, kind: 'PLAN', body: 'waiting for London' })
    const trade = await aCard({ account_id: accountId, kind: 'TRADE', from_plan_card_id: plan.id })
    expect((await send('POST', '/api/backups')).status).toBe(201)
    await send('DELETE', `/api/cards/${plan.id}`)

    const counts = await json<{ linked: unknown; backups: unknown }>(send('GET', `/api/cards/${plan.id}/permanent-counts`))
    expect(counts.linked).toEqual({ live: 1, deleted: 0 })
    expect(counts.backups).toEqual({ holding: 1, kept: 7, oldest: AT })

    await send('DELETE', `/api/cards/${plan.id}/permanent`)
    const day = await json<{ cards: Card[] }>(send('GET', `/api/accounts/${accountId}/days/${DAY}`))
    expect(day.cards).toEqual([{ ...trade, from_plan_card_id: null }])
  })
})

describe('the balance and the automatic backup', () => {
  /** 1,000,000 + 25,000 = 1,025,000 once the loss is deleted — and still, once it is destroyed. */
  it('leaves the balance where the soft delete put it', async () => {
    const accountId = await anAccount()
    await aCard({ account_id: accountId, kind: 'RESULT', profit_minor: 25_000, loss_minor: 0, occurred_at: '2026-09-17T10:00:00+03:30' })
    const lost = await aCard({ account_id: accountId, kind: 'RESULT', profit_minor: 0, loss_minor: 7_550, occurred_at: '2026-09-17T12:00:00+03:30' })
    const readBalance = async () =>
      (await json<{ balance_minor: number }>(send('GET', `/api/accounts/${accountId}/days/${DAY}`))).balance_minor

    await send('DELETE', `/api/cards/${lost.id}`)
    expect(await readBalance()).toBe(1_025_000)
    await send('DELETE', `/api/cards/${lost.id}/permanent`)
    expect(await readBalance()).toBe(1_025_000)
  })

  it('takes the day’s backup after a permanent delete, and not after a refused one', async () => {
    const accountId = await anAccount()
    const card = await aCard({ account_id: accountId, kind: 'NOTE' })
    await send('DELETE', `/api/cards/${card.id}`)
    await settle()
    const before = writes

    await send('DELETE', `/api/cards/${card.id}/permanent`)
    await send('DELETE', `/api/cards/${card.id}/permanent`)
    await settle()
    expect(writes - before).toBe(1)
  })

  it('reads out the data folder and the deleted cards kept', async () => {
    const accountId = await anAccount()
    const card = await aCard({ account_id: accountId, kind: 'NOTE' })
    await send('DELETE', `/api/cards/${card.id}`)
    const storage = await json<{ bytes: number; deletedCards: number }>(send('GET', '/api/backups/storage'))
    expect(storage.deletedCards).toBe(1)
    expect(storage.bytes).toBeGreaterThan(0)
  })
})
