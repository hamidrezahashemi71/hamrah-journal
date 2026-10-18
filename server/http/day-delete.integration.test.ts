import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { DailyBackup } from '../backup/daily.ts'
import { createCardImage } from '../repository/card-images.ts'
import { makeImage } from '../test-support/fixtures.ts'
import { listFilesRecursively, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **"Delete all" for one account's day** (UX-1 item 2, D-363) — through the route the page calls.
 *
 * The owner's one condition: it never touches another day or another account. So every case seeds a neighbour on each
 * side — the day before on the same account, and the same day on a second account — and checks they are untouched.
 * The mark is `deleteCard`'s (D-218): rows, images and files all stay, and each card comes back alone. Balances are
 * worked by hand beside them.
 */

let temp: TempDb
let app: ReturnType<typeof createApp>
let idCounter: number
let writes: number

const AT = '2026-10-09T21:40:00+03:30'
const DAY = '2026-10-09'
const DAY_BEFORE = '2026-10-08'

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

async function anAccount(name: string): Promise<string> {
  const account = await json<{ id: string }>(
    send('POST', '/api/accounts', { name, account_type: 'PROP', broker: 'FTMO', opened_on: '2026-09-01', initial_balance_minor: 1_000_000 }),
  )
  return account.id
}

async function aCard(body: Record<string, unknown>): Promise<Card> {
  const response = await send('POST', '/api/cards', { day: DAY, ...body })
  expect(response.status, await response.clone().text()).toBe(201)
  return json<Card>(response)
}

const liveIds = async (accountId: string, day: string): Promise<string[]> =>
  (await json<{ cards: Card[] }>(send('GET', `/api/accounts/${accountId}/days/${day}`))).cards.map((card) => card.id)
const balanceOf = async (accountId: string): Promise<number> =>
  (await json<{ balance_minor: number }>(send('GET', `/api/accounts/${accountId}/months/2026-10`))).balance_minor
interface DayCounts {
  ids: string[]
  images: number
  linked_elsewhere: number
}
const countsOf = (accountId: string, day: string) => json<DayCounts>(send('GET', `/api/accounts/${accountId}/days/${day}/delete-counts`))
const deleteIds = (accountId: string, day: string, ids: readonly string[]) =>
  send('DELETE', `/api/accounts/${accountId}/days/${day}/cards`, { ids })
/** As the confirmation does it: read the counts, then confirm exactly those cards. */
const deleteAll = async (accountId: string, day: string) => deleteIds(accountId, day, (await countsOf(accountId, day)).ids)
const settle = () => new Promise((resolve) => setImmediate(resolve))

describe('the day, and only the day', () => {
  /**
   *   1,000,000 opening
   *   +  10,000 on 10-08 (stays)        -> 1,010,000
   *   +  25,000 on 10-09 (deleted)      -> 1,035,000
   *   -   7,550 on 10-09 (deleted)      -> 1,027,450
   *
   * After "delete all" on 10-09: 1,010,000. Each card restored alone brings its own amount back.
   */
  it('marks every live card of that account’s day, and none of the day before or of another account', async () => {
    const accountId = await anAccount('Prop challenge')
    const otherId = await anAccount('Second account')
    const before = await aCard({ account_id: accountId, day: DAY_BEFORE, kind: 'RESULT', profit_minor: 10_000, loss_minor: 0 })
    const won = await aCard({ account_id: accountId, kind: 'RESULT', profit_minor: 25_000, loss_minor: 0, occurred_at: '2026-10-09T10:00:00+03:30' })
    const lost = await aCard({ account_id: accountId, kind: 'RESULT', profit_minor: 0, loss_minor: 7_550, occurred_at: '2026-10-09T12:00:00+03:30' })
    const note = await aCard({ account_id: accountId, kind: 'NOTE', body: 'The day' })
    const neighbour = await aCard({ account_id: otherId, kind: 'NOTE', body: 'Same day, other account' })
    expect(await balanceOf(accountId)).toBe(1_027_450)

    const response = await deleteAll(accountId, DAY)
    expect(response.status).toBe(200)
    const marked = await json<Card[]>(response)

    expect(marked.map((card) => card.id)).toEqual([won.id, lost.id, note.id])
    expect(marked.every((card) => card.deleted_at === AT)).toBe(true)
    expect(await liveIds(accountId, DAY)).toEqual([])
    expect(await liveIds(accountId, DAY_BEFORE)).toEqual([before.id])
    expect(await liveIds(otherId, DAY)).toEqual([neighbour.id])
    expect(await balanceOf(accountId)).toBe(1_010_000)

    expect((await send('POST', `/api/cards/${lost.id}/restore`)).status).toBe(200)
    expect(await balanceOf(accountId)).toBe(1_002_450)
    expect((await send('POST', `/api/cards/${won.id}/restore`)).status).toBe(200)
    expect(await balanceOf(accountId)).toBe(1_027_450)
  })

  it('leaves a card already deleted with its own instant, and an empty day answers an empty list', async () => {
    const accountId = await anAccount('Prop challenge')
    const earlier = await aCard({ account_id: accountId, kind: 'NOTE', body: 'Deleted first' })
    const later = await aCard({ account_id: accountId, kind: 'NOTE', body: 'Still live' })
    await send('DELETE', `/api/cards/${earlier.id}`)

    const marked = await json<Card[]>(deleteAll(accountId, DAY))
    expect(marked.map((card) => card.id)).toEqual([later.id])
    const deleted = await json<Card[]>(send('GET', `/api/accounts/${accountId}/days/${DAY}/deleted`))
    expect(deleted.map((card) => card.id).sort()).toEqual([earlier.id, later.id].sort())

    expect(await json<Card[]>(deleteAll(accountId, DAY))).toEqual([])
    expect(await json<Card[]>(deleteAll(accountId, '2026-10-01'))).toEqual([])
  })

  it('is a 404 for an account that does not exist and a 400 for a day that is not one', async () => {
    const accountId = await anAccount('Prop challenge')
    expect((await deleteIds('00000000-0000-4000-8000-999999999999', DAY, [])).status).toBe(404)
    expect((await deleteIds(accountId, '2026-13-40', [])).status).toBe(400)
    expect((await send('GET', `/api/accounts/${accountId}/days/2026-13-40/delete-counts`)).status).toBe(400)
  })
})

/**
 * **Only what he was shown** (`data-integrity-reviewer`, UX-1): the confirmation states counts read when it opened. A
 * card written after that — a sync, a second tab — must not be marked uncounted; the day changed, so nothing is marked
 * and the answer carries the day as it now is.
 */
describe('a day that changed under the confirmation', () => {
  it('marks nothing and answers 409 with the new counts when a card was written since', async () => {
    const accountId = await anAccount('Prop challenge')
    await aCard({ account_id: accountId, kind: 'NOTE', body: 'Counted' })
    const shown = await countsOf(accountId, DAY)
    const written = await aCard({ account_id: accountId, kind: 'NOTE', body: 'Written after the dialog opened' })

    const response = await deleteIds(accountId, DAY, shown.ids)
    expect(response.status).toBe(409)
    const body = await json<{ counts: DayCounts }>(response)
    expect(body.counts.ids).toEqual([...shown.ids, written.id])
    expect(await liveIds(accountId, DAY)).toEqual([...shown.ids, written.id])
  })

  it('marks nothing when one of the counted cards was deleted since', async () => {
    const accountId = await anAccount('Prop challenge')
    const first = await aCard({ account_id: accountId, kind: 'NOTE', body: 'One' })
    await aCard({ account_id: accountId, kind: 'NOTE', body: 'Two' })
    const shown = await countsOf(accountId, DAY)
    await send('DELETE', `/api/cards/${first.id}`)

    expect((await deleteIds(accountId, DAY, shown.ids)).status).toBe(409)
    expect((await liveIds(accountId, DAY)).length).toBe(1)
  })
})

describe('what the confirmation counts', () => {
  /**
   * A plan today and the trade recorded from it yesterday: deleting today's cards destroys the plan at zero, and the
   * trade — on another day, not deleted — loses its link for good. Within the day a link costs nothing: both go.
   */
  it('counts the images of the day and the cards on other days linked to its cards', async () => {
    const accountId = await anAccount('Prop challenge')
    const plan = await aCard({
      account_id: accountId, kind: 'PLAN', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 440_000,
      stop_price_scaled: 439_000, target_price_scaled: 440_400, volume_lots_hundredths: 10, risk_pct_bp: 100, risk_input_mode: 'PERCENT',
    })
    const trade = {
      account_id: accountId, kind: 'TRADE', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 440_000,
      stop_price_scaled: 439_000, target_price_scaled: 440_400, volume_lots_hundredths: 10, risk_pct_bp: 100,
      risk_input_mode: 'PERCENT', from_plan_card_id: plan.id,
    }
    await aCard({ ...trade, day: DAY })
    await aCard({ ...trade, day: DAY_BEFORE })
    const note = await aCard({ account_id: accountId, kind: 'NOTE', body: 'With a screenshot' })
    createCardImage(temp.db, makeImage(note.id), { by: 'owner' })

    const counts = await countsOf(accountId, DAY)
    expect(counts.ids).toHaveLength(3)
    expect(counts.images).toBe(1)
    expect(counts.linked_elsewhere).toBe(1)
  })

  /**
   * A plan on another day, drawn from an analysis of this one (0030, PLAN-1; `data-integrity-reviewer`): it stays and
   * loses that link when the window runs out, so it is counted. One drawn from it on the SAME day is among the cards
   * being deleted, and is not counted as elsewhere. Red first, against this file alone: the count was 0.
   */
  it('counts a plan on another day drawn from one of the day’s analyses', async () => {
    const accountId = await anAccount('Prop challenge')
    const analysis = await aCard({ account_id: accountId, kind: 'ANALYSIS', body: 'Gold under the Asia high.' })
    await aCard({ account_id: accountId, kind: 'PLAN', day: DAY_BEFORE, direction: 'SHORT', analysis_card_id: analysis.id })
    await aCard({ account_id: accountId, kind: 'PLAN', day: DAY, direction: 'LONG', analysis_card_id: analysis.id })

    const counts = await countsOf(accountId, DAY)
    expect(counts.ids).toHaveLength(2)
    expect(counts.linked_elsewhere).toBe(1)
  })
})

describe('what a delete keeps', () => {
  it('keeps every image row and file, and takes the automatic backup', async () => {
    const accountId = await anAccount('Prop challenge')
    const card = await aCard({ account_id: accountId, kind: 'NOTE', body: 'With a screenshot' })
    const image = makeImage(card.id)
    createCardImage(temp.db, image, { by: 'owner' })
    for (const relative of [image.file_path, image.thumb_path ?? '']) {
      const absolute = path.join(temp.mediaRoot, relative)
      fs.mkdirSync(path.dirname(absolute), { recursive: true })
      fs.writeFileSync(absolute, 'not really a png')
    }
    const files = listFilesRecursively(temp.mediaRoot)
    await settle()
    const writesBefore = writes

    await deleteAll(accountId, DAY)
    await settle()

    expect(listFilesRecursively(temp.mediaRoot)).toEqual(files)
    expect(writes).toBe(writesBefore + 1)
    expect((await send('POST', `/api/cards/${card.id}/restore`)).status).toBe(200)
    const day = await json<{ images: Record<string, unknown[]> }>(send('GET', `/api/accounts/${accountId}/days/${DAY}`))
    expect(day.images[card.id]).toHaveLength(1)
  })
})
