import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createApp } from './app.ts'
import { createCardImage } from '../repository/card-images.ts'
import { makeImage } from '../test-support/fixtures.ts'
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
      id: '00000000-0000-4000-8000-000000000001',
      created_at: AT,
      updated_at: AT,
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
    })
  })

  it('deletes an account and cascades its cards away', async () => {
    const accountId = await createAccount()
    await post('/api/cards', { account_id: accountId, kind: 'ANALYSIS' })

    const response = await app.request(`/api/accounts/${accountId}`, { method: 'DELETE' })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ cards: 1, images: 0 })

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
      createCardImage(temp.db, makeImage(id, { sort_index: index }))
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
        { day: '2026-09-01', count: 1 },
        { day: '2026-09-09', count: 2 },
      ],
      balance_minor: 1_000_000,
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
