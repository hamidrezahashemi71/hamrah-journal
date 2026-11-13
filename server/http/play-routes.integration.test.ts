import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { PlayTagged, UntaggedToday } from '../../shared/schemas/play-tag.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { getCard } from '../repository/cards.ts'
import { addDayEnd } from '../repository/day-ends.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **A trade's play, settled after the fact, over http** (PLAY-1A item 1.3; his Q3, D-993). The broker's clock is UTC+3
 * and his is Tehran's, UTC+3:30: at 20:45 UTC the broker is still on the 14th while his own day is the 15th — a trade he
 * filed under the 15th at 20:40 UTC is the broker's 14th, and is listed with it.
 *
 * Red-proofs, each against this file alone: `setup_id IS NULL` dropped from the UPDATE (his «بدون پلی» overwritten); the
 * list drawn before «پایان روز»; a later leg listed beside its leg 1.
 */
const LOGIN = 96_938
const NOW = new Date('2026-10-14T20:45:00Z')

let temp: TempDb
let app: ReturnType<typeof createApp>
beforeEach(() => {
  temp = makeTempDb()
  app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => NOW, newId: () => crypto.randomUUID() })
})
afterEach(() => { temp.cleanup() })

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

async function measuredAccount(login = LOGIN): Promise<string> {
  const response = await app.request('/api/accounts', json('POST', { name: `Alpari ${String(login)}`, account_type: 'PROP', broker: 'Alpari', opened_on: '2026-10-01', initial_balance_minor: 2_500_000, mt5_account_number: login }))
  expect(response.status, await response.clone().text()).toBe(201)
  const id = ((await response.json()) as { id: string }).id
  recordOffset(temp.db, { account_id: id, login, broker_day: '2026-10-10', offset_minutes: 180, measured_at: '2026-10-10T12:00:00+03:30' })
  return id
}
async function trade(accountId: string, day: string, utc: string, more: Record<string, unknown> = {}): Promise<Card> {
  const response = await app.request('/api/cards', json('POST', { account_id: accountId, kind: 'TRADE', day, occurred_at: utc, body: '', timeframe: 'M1', symbol: 'XAUUSD', direction: 'LONG', ...more }))
  expect(response.status, await response.clone().text()).toBe(201)
  return (await response.json()) as Card
}
const untagged = async (accountId: string): Promise<UntaggedToday> => (await (await app.request(`/api/plays/accounts/${accountId}/untagged-today`)).json()) as UntaggedToday
/** «پایان روز» as its own route writes it (`day-mood-routes.ts`, mounted with the live guard) — the broker's day, now. */
const endDay = (accountId: string): void => {
  addDayEnd(temp.db, { id: crypto.randomUUID(), account_id: accountId, broker_day: '2026-10-14', ended_at: NOW.toISOString(), ended_by: 'MANUAL', end_note: null })
}
const tag = (accountId: string, card_ids: string[], setup_id: string) => app.request(`/api/plays/accounts/${accountId}/tag`, json('POST', { card_ids, setup_id }))
const setupOf = (id: string): string | null | undefined => getCard(temp.db, id)?.setup_id

describe('today’s untagged trades', () => {
  it('are listed only once «پایان روز» is pressed — on the broker’s day, leg 1 or no leg, naming no play', async () => {
    const id = await measuredAccount()
    const early = await trade(id, '2026-10-14', '2026-10-14T07:10:00Z')
    const late = await trade(id, '2026-10-15', '2026-10-14T20:40:00Z') // his 15th, the broker's 14th
    await trade(id, '2026-10-13', '2026-10-13T08:00:00Z') // yesterday's
    await trade(id, '2026-10-14', '2026-10-14T08:00:00Z', { setup_id: 'NONE' }) // «بدون پلی» is a play
    await trade(id, '2026-10-14', '2026-10-14T09:00:00Z', { setup_id: 'SP2L@1.0' })
    const gone = await trade(id, '2026-10-14', '2026-10-14T10:00:00Z')
    deleteCard(temp.db, gone.id, '2026-10-14T23:00:00+03:00')
    const pyramid = 'DEAL:1001'
    const leg1 = await trade(id, '2026-10-14', '2026-10-14T11:00:00Z', { pyramid_id: pyramid, leg_index: 1 })
    await trade(id, '2026-10-14', '2026-10-14T11:20:00Z', { pyramid_id: pyramid, leg_index: 2 })

    expect(await untagged(id)).toEqual({ day: '2026-10-14', ended: false, trades: [] })
    endDay(id)
    const today = await untagged(id)
    expect(today.ended).toBe(true)
    expect(today.trades.map((one) => one.card_id)).toEqual([early.id, leg1.id, late.id])
    expect(today.trades[2]).toEqual({ card_id: late.id, day: '2026-10-15', occurred_at: late.occurred_at, symbol: 'XAUUSD', direction: 'LONG' })
  })
})

describe('the press', () => {
  it('writes the play into a blank, with its revision — and never over one he set, «بدون پلی» included', async () => {
    const id = await measuredAccount()
    const blank = await trade(id, '2026-10-14', '2026-10-14T07:10:00Z')
    const none = await trade(id, '2026-10-14', '2026-10-14T08:00:00Z', { setup_id: 'NONE' })
    const response = await tag(id, [blank.id, none.id], 'SP2L@1.0')
    expect(response.status).toBe(200)
    expect((await response.json()) as PlayTagged).toEqual({ tagged: [blank.id], skipped: [none.id] })
    expect([setupOf(blank.id), setupOf(none.id)]).toEqual(['SP2L@1.0', 'NONE'])
    const revisions = (await (await app.request(`/api/cards/${blank.id}/revisions`)).json()) as unknown[]
    expect(revisions).toHaveLength(2) // the create, and the press
    // A second press changes nothing: it holds a play now.
    expect(await (await tag(id, [blank.id], 'NONE')).json()).toEqual({ tagged: [], skipped: [blank.id] })
  })

  it('skips a later leg and another account’s trade, and refuses a play the list does not hold — nothing written', async () => {
    const id = await measuredAccount()
    const other = await measuredAccount(53_238_766)
    const theirs = await trade(other, '2026-10-14', '2026-10-14T07:00:00Z')
    const pyramid = 'DEAL:1001'
    // A later leg follows its live leg 1 (D-540). One whose leg 1 is in the bin or never recorded is its own press since
    // PLAYS-1B (D-997; `card-play.integration.test.ts`), so this one's leg 1 is here.
    await trade(id, '2026-10-14', '2026-10-14T11:00:00Z', { mt5_ticket: pyramid, pyramid_id: pyramid, leg_index: 1 })
    const leg2 = await trade(id, '2026-10-14', '2026-10-14T11:20:00Z', { pyramid_id: pyramid, leg_index: 2 })
    expect(await (await tag(id, [theirs.id, leg2.id], 'NONE')).json()).toEqual({ tagged: [], skipped: [theirs.id, leg2.id] })
    const refused = await tag(id, [leg2.id], 'PLAY-9@1')
    expect([refused.status, await refused.json()]).toEqual([400, { error: 'there is no setup PLAY-9@1' }])
    expect([setupOf(theirs.id), setupOf(leg2.id)]).toEqual([null, null])
  })

  it('skips a trade in the bin, and tags a card named twice once (data-integrity-reviewer note 11)', async () => {
    const id = await measuredAccount()
    const binned = await trade(id, '2026-10-14', '2026-10-14T07:10:00Z')
    deleteCard(temp.db, binned.id, '2026-10-14T23:00:00+03:00')
    const twice = await trade(id, '2026-10-14', '2026-10-14T08:00:00Z')
    expect(await (await tag(id, [binned.id, twice.id, twice.id], 'NONE')).json()).toEqual({ tagged: [twice.id], skipped: [binned.id] })
    expect(temp.db.prepare('SELECT setup_id FROM cards WHERE id = ?').get(binned.id)).toEqual({ setup_id: null }) // cards-visibility: the binned row read on purpose
    expect((await (await app.request(`/api/cards/${twice.id}/revisions`)).json() as unknown[]).length).toBe(2)
  })
})
