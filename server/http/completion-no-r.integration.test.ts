import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { CompletionSchema, type Completion } from '../../shared/schemas/completion.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { D1, D2, D3, seedStatsJournal } from '../test-support/stats-journal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import { statsRoutes } from './stats-routes.ts'

/**
 * **«تکمیل داده‌ها»'s second section over http** (PLAYS-1C, D-1001, D-1002): on the statistics' own journal — where every
 * closed trade has an R — three more on D2: one that never had a stop, one with a stop seen only at startup, one with a
 * stop but no volume; and an open one on D3 with no stop. The section lists the three closed, oldest first, each with
 * its cause, never the open one; a risk typed shows on its row with its R and moment; **what is listed is what the press
 * can type** (D-997's rule: every untyped row is typed, none refused); a stop recorded later takes the row off the list.
 *
 * Red-proof, against this file alone: the open trade listed (the `state` filter taken out of `noRRowsOf`).
 */
const T0 = new Date('2026-10-22T11:32:05Z')
let temp: TempDb
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  accountId = seedStatsJournal(temp.db).account.id
})
afterEach(() => { temp.cleanup() })

const stats = () => statsRoutes({
  db: temp.db, dbFile: temp.dbFile, mediaRoot: temp.mediaRoot, exportRoot: null, newId: () => crypto.randomUUID(), pickFolder: () => Promise.resolve(null), today: () => D3, dataRoot: temp.dataRoot,
})
const app = () => createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => T0, newId: () => crypto.randomUUID() })
async function read(from = D1, to = D3): Promise<Completion> {
  const response = await stats().request(`/accounts/${accountId}/completion?from=${from}&to=${to}`)
  expect(response.status, await response.clone().text()).toBe(200)
  return CompletionSchema.parse(await response.json())
}
const type = (card_id: string, risk_minor: number) =>
  app().request(`/api/completion/accounts/${accountId}/typed-risk`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ card_id, risk_minor }) })

function trade(day: string, hhmm: string, overrides: Partial<Card>, loss: number | null = 600): Card {
  const made = createCard(temp.db, makeTradeCard(accountId, { day, occurred_at: `${day}T${hhmm}:00+03:30`, volume_lots_hundredths: 1, ...overrides }), BY_OWNER)
  if (loss !== null) createCard(temp.db, makeResultCard(accountId, { day, occurred_at: `${day}T${hhmm.slice(0, 3)}50:00+03:30`, settles_card_id: made.id, loss_minor: loss }), BY_OWNER)
  return made
}
const NO_STOP = { stop_price_scaled: null, target_price_scaled: null }

describe('GET …/completion — the closed trades with no R', () => {
  it('lists each closed trade of the range with no R from a stop, oldest first, with its cause — never an open one', async () => {
    const unseen = trade(D2, '13:00', { ...NO_STOP, startup_stop_scaled: 438_941 })
    const noStop = trade(D2, '11:00', NO_STOP)
    const noVolume = trade(D2, '12:00', { volume_lots_hundredths: null })
    trade(D3, '10:00', NO_STOP, null) // still open: no R yet because it is open — not this section's
    const { no_r: rows } = await read()
    expect(rows.map((row) => [row.card_id, row.journal_day, row.occurred_at.slice(11, 16), row.direction, row.symbol, row.entry, row.net_minor, row.cause, row.typed])).toEqual([
      [noStop.id, D2, '11:00', 'LONG', 'XAUUSD', '4394.12', -600, 'NO_STOP', null],
      [noVolume.id, D2, '12:00', 'LONG', 'XAUUSD', '4394.12', -600, 'RISK_UNKNOWN', null],
      [unseen.id, D2, '13:00', 'LONG', 'XAUUSD', '4394.12', -600, 'STOP_LATER_UNSEEN', null],
    ])
    expect((await read(D1, D1)).no_r).toEqual([]) // the range, both ends included
  })

  it('lists exactly what the press can type: each untyped row typed, none refused — then each shows its risk, R and moment', async () => {
    trade(D2, '11:00', NO_STOP)
    trade(D2, '12:00', { volume_lots_hundredths: null })
    trade(D2, '13:00', { ...NO_STOP, startup_stop_scaled: 438_941 })
    const listed = (await read()).no_r
    expect(listed).toHaveLength(3)
    for (const row of listed) expect((await type(row.card_id, 500)).status, row.card_id).toBe(200)
    const after = (await read()).no_r
    expect(after.map((row) => row.typed)).toEqual(Array.from({ length: 3 }, () => ({ risk_minor: 500, r_hundredths: -120, at: '2026-10-22T15:02:05+03:30' })))
  })

  it('takes a row off once a stop recorded for it gives the trade its R', async () => {
    const noStop = trade(D2, '11:00', NO_STOP)
    temp.db.prepare("UPDATE cards SET stop_price_scaled = 438941, stop_source = 'RECORDER', stop_set_broker_time = '2026-10-21T10:00:40' WHERE id = ?").run(noStop.id)
    expect((await read()).no_r).toEqual([])
  })
})
