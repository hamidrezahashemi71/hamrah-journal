import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { CardRevision } from '../../shared/schemas/card-revision.ts'
import type { LiveEvent } from '../../shared/schemas/live-event.ts'
import { applyDaySyncWrites } from '../repository/card-batch.ts'
import { createCardImage } from '../repository/card-images.ts'
import { fillBlanks } from '../repository/card-link.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { createCard, listAllCards } from '../repository/cards.ts'
import { makeImage, makeResultCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **A #live is born only of his own edit of an OPEN #trade** (LIVE-1, owner's rulings of 2026-11-02 14:35) — through the
 * real routes he edits with, and beside them every writer that is not his: the day sync, the guard's recording, a
 * filled blank, an automatic screenshot. Each of those writes the same open trade and must file nothing.
 *
 * Red-proofs, each against this file alone: `fileLiveMoment` called from `applyDaySyncWrites` (the sync case red); the
 * actor condition dropped from `liveAnnotationOf` with the route passing `sync` (the first case's twin red); the open
 * test inverted (the closed-trade case red).
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
let ids: number
let clock: Date

const DAY = '2026-11-02'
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

async function account(): Promise<string> {
  const response = await send('POST', '/api/accounts', { name: 'Alpari-25K', account_type: 'PROP', broker: 'Alpari', opened_on: '2026-10-01', initial_balance_minor: 2_500_000 })
  return ((await response.json()) as { id: string }).id
}

async function card(body: Record<string, unknown>): Promise<Card> {
  const response = await send('POST', '/api/cards', { day: DAY, occurred_at: `${DAY}T13:30:00+03:30`, ...body })
  expect(response.status, await response.clone().text()).toBe(201)
  return (await response.json()) as Card
}

async function upload(cardId: string, revision: string | null): Promise<Response> {
  const form = new FormData()
  form.append('file', new File([new Uint8Array(PNG)], 'chart.png', { type: 'image/png' }))
  form.append('original_name', 'chart.png')
  if (revision !== null) form.append('revision_id', revision)
  return app.request(`/api/cards/${cardId}/images`, { method: 'POST', body: form })
}

const lives = (): Card[] => listAllCards(temp.db).filter((one) => one.live_of_card_id !== null)
const dayRead = async (accountId: string) =>
  (await (await send('GET', `/api/accounts/${accountId}/days/${DAY}`)).json()) as { cards: Card[]; live_events: Record<string, LiveEvent> }

describe('a #live is born of his own edit of an open #trade', () => {
  it('files his edit as one #live under it — the text he added, at the moment of the save, by the journal, its event on the day read', async () => {
    const accountId = await account()
    const trade = await card({ account_id: accountId, kind: 'TRADE', mt5_ticket: 'DEAL:2001', body: 'Long from the sweep.', risk_pct_bp: 100 })

    const patched = await send('PATCH', `/api/cards/${trade.id}`, { body: 'Long from the sweep.\nمارکت یک کف بالاتر ساخت', risk_pct_bp: 50 })
    expect(patched.status).toBe(200)

    const [live, ...more] = lives()
    expect(more).toEqual([])
    expect(live).toMatchObject({
      kind: 'LIVE', account_id: accountId, day: DAY, body: 'مارکت یک کف بالاتر ساخت',
      live_of_card_id: trade.id, attached_to_card_id: trade.id, occurred_at: '2026-11-02T14:21:00+03:30',
    })
    const born = listRevisions(temp.db, live?.id ?? '')
    expect(born.map((one: CardRevision) => [one.seq, one.actor])).toEqual([[0, 'system']])
    const tradeRevision = listRevisions(temp.db, trade.id)[0]
    expect(live?.live_revision_id).toBe(tradeRevision?.id)

    const read = await dayRead(accountId)
    expect(read.cards.map((one) => one.id)).toContain(live?.id)
    expect(read.live_events[live?.id ?? '']?.changes).toEqual([{ field: 'risk_pct_bp', from: 100, to: 50 }])
  })

  it('files a screenshot pasted onto the open trade outside a save, with its image; one joining his save files nothing more', async () => {
    const accountId = await account()
    const trade = await card({ account_id: accountId, kind: 'TRADE', mt5_ticket: 'DEAL:2002' })

    expect((await upload(trade.id, null)).status).toBe(201)
    const [live] = lives()
    expect(live?.body).toBe('')
    const read = await dayRead(accountId)
    expect(read.live_events[live?.id ?? '']?.images.map((image) => image.original_name)).toEqual(['chart.png'])

    // His next save, then its screenshot joining it — one save, one revision, one #live (D-604).
    const saved = await send('PATCH', `/api/cards/${trade.id}`, { body: 'Stop to break-even.' })
    const revision = saved.headers.get('Hamrah-Revision')
    expect(revision).not.toBeNull()
    expect((await upload(trade.id, revision)).status).toBe(201)
    expect(lives()).toHaveLength(2)
  })

  it('files nothing for a closed trade, a trade he typed, a #plan, or a save that changed nothing', async () => {
    const accountId = await account()
    const closed = await card({ account_id: accountId, kind: 'TRADE', mt5_ticket: 'DEAL:2003', body: 'Taken.' })
    // No ticket: a record he typed, whose typed #result never links to it — never "open" (`data-integrity-reviewer`, M1).
    const typed = await card({ account_id: accountId, kind: 'TRADE', body: 'Back-filled.' })
    createCard(temp.db, makeResultCard(accountId, { day: DAY, settles_card_id: closed.id, occurred_at: `${DAY}T14:00:00+03:30` }), { by: 'sync' })
    const plan = await card({ account_id: accountId, kind: 'PLAN', body: 'If it sweeps.' })
    const open = await card({ account_id: accountId, kind: 'TRADE', mt5_ticket: 'DEAL:2004', body: 'Same.' })

    expect((await send('PATCH', `/api/cards/${closed.id}`, { body: 'Taken. Closed at the target.' })).status).toBe(200)
    expect((await send('PATCH', `/api/cards/${typed.id}`, { body: 'Back-filled. Fixed a typo.' })).status).toBe(200)
    expect((await send('PATCH', `/api/cards/${plan.id}`, { body: 'If it sweeps — or not.' })).status).toBe(200)
    expect((await send('PATCH', `/api/cards/${open.id}`, { body: 'Same.' })).status).toBe(200)

    expect(lives()).toEqual([])
  })

  it('files nothing for the day sync, a filled blank, the guard’s recording or an automatic screenshot on the same open trade', async () => {
    const accountId = await account()
    const trade = await card({ account_id: accountId, kind: 'TRADE', mt5_ticket: 'DEAL:2005', body: 'From MetaTrader.' })
    const at = '2026-11-02T14:25:00+03:30'

    applyDaySyncWrites(temp.db, [{ fill: { card_id: trade.id, values: { commission_minor: -700 } } }], at) // the day sync's apply
    fillBlanks(temp.db, { card_id: trade.id, values: { swap_minor: 0 } }, at, { by: 'sync' }) // a pass's blank
    createCardImage(temp.db, makeImage(trade.id), { by: 'system' }) // the guard's automatic screenshot (`live/shots.ts`)

    expect(listRevisions(temp.db, trade.id).filter((one) => one.seq > 0).map((one) => one.actor)).toEqual(['system', 'sync', 'sync'])
    expect(lives()).toEqual([])
  })
})
