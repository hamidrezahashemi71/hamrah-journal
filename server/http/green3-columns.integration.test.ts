import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ENTRY_TYPES } from '../../shared/schemas/entry-type.ts'
import { EXIT_WHYS } from '../../shared/schemas/exit-why.ts'
import { getCard } from '../repository/cards.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **A plan's entry type and a result's exit reason, through the card's own create and patch** (GREEN-3 A and C,
 * D-682) — every value of each enum comes back as sent; each is refused on the other kinds and outside its list; and
 * «از دست رفت»'s three columns are its route's alone, never a patch's.
 *
 * Red-proofs, each against this file alone: `entry_type` left out of the plan's payload (refused on a plan);
 * `missed_at` taken out of the patch's omissions (the forged patch wrote it).
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
beforeEach(() => {
  temp = makeTempDb()
  app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date('2026-10-21T10:30:00+03:30') })
})
afterEach(() => { temp.cleanup() })

const send = (method: string, path: string, body: unknown) =>
  app.request(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

async function account(): Promise<string> {
  const response = await send('POST', '/api/accounts', { name: 'FeneFX', account_type: 'PROP', broker: 'FeneFX', opened_on: '2026-10-01', initial_balance_minor: 1_000_000 })
  return ((await response.json()) as { id: string }).id
}

describe('entry_type on a plan', () => {
  it('takes every one of the eight on create, and each again by a patch', async () => {
    const id = await account()
    for (const entry_type of ENTRY_TYPES) {
      const created = await send('POST', '/api/cards', { account_id: id, kind: 'PLAN', entry_type })
      expect(created.status).toBe(201)
      const card = (await created.json()) as { id: string; entry_type: string }
      expect(card.entry_type).toBe(entry_type)
      expect((await send('PATCH', `/api/cards/${card.id}`, { entry_type: null })).status).toBe(200)
      expect(getCard(temp.db, card.id)?.entry_type).toBeNull()
    }
  })

  it('is refused on any other kind, and outside the eight', async () => {
    const id = await account()
    expect((await send('POST', '/api/cards', { account_id: id, kind: 'NOTE', entry_type: 'FIRST_TOUCH' })).status).toBe(400)
    expect((await send('POST', '/api/cards', { account_id: id, kind: 'PLAN', entry_type: 'SP2L' })).status).toBe(400)
  })
})

describe('exit_why on a result', () => {
  it('takes every one of the nine on a result he typed — no ticket needed — and leaves MetaTrader’s reason alone', async () => {
    const id = await account()
    for (const exit_why of EXIT_WHYS) {
      const created = await send('POST', '/api/cards', { account_id: id, kind: 'RESULT', profit_minor: 0, loss_minor: 500, exit_why })
      expect(created.status).toBe(201)
      const card = (await created.json()) as { id: string; exit_why: string; exit_reason: string | null }
      expect([card.exit_why, card.exit_reason]).toEqual([exit_why, null])
    }
  })

  it('is refused on any other kind, and outside the nine', async () => {
    const id = await account()
    expect((await send('POST', '/api/cards', { account_id: id, kind: 'TRADE', exit_why: 'FEAR' })).status).toBe(400)
    expect((await send('POST', '/api/cards', { account_id: id, kind: 'RESULT', profit_minor: 0, loss_minor: 1, exit_why: 'PANIC' })).status).toBe(400)
  })
})

describe('«از دست رفت»’s columns', () => {
  it('are refused in a create and in a patch: only its own route writes them', async () => {
    const id = await account()
    expect((await send('POST', '/api/cards', { account_id: id, kind: 'PLAN', missed_at: '2026-10-21T07:00:00.000Z' })).status).toBe(400)
    const plan = (await (await send('POST', '/api/cards', { account_id: id, kind: 'PLAN' })).json()) as { id: string }
    expect((await send('PATCH', `/api/cards/${plan.id}`, { missed_at: '2026-10-21T07:00:00.000Z', hypo_outcome: 'TARGET', hypo_at: '2026-10-21T07:05:00.000Z' })).status).toBe(400)
    expect(getCard(temp.db, plan.id)).toMatchObject({ missed_at: null, hypo_outcome: null, hypo_at: null })
  })
})
