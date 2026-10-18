import { createServer, type Server } from 'node:http'

import type { Hono } from 'hono'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { LOG_20261006, RECORDER_20261006, RECORDER_20261008 } from '../../shared/stops/fixtures-53196379.ts'
import { createAccount } from '../repository/accounts.ts'
import { fillStops } from '../repository/card-stops.ts'
import { createCard, getCard, updateCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { NO_STOP_FILES, type StopFileSource } from '../terminal/stop-files.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { makeAccount, makeTradeCard } from '../test-support/fixtures.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import type { DaySyncAnswer } from './day-sync.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **The stops reach the cards he already has — blank columns only** (day 23C-2, D-375): his 2026-10-06 through the real
 * app, with his recorder files and that day's log served by a stand-in for the connector's two file reads. The cards are
 * written as the sync wrote them before 23C-2: a ticket, the broker's figures, and no stop.
 */

let temp: TempDb
let fake: Server | null = null
const originalTz = process.env.TZ

beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(async () => {
  temp.cleanup()
  if (fake !== null) await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
  fake = null
})

const DAY = '2026-10-06'
const AT = '2026-10-09T12:00:00+03:30'
const GOLD_001 = 'DEAL:341997839' // position 385735537: its opening order was read, and carried no stop

/** The connector's two file reads, as his machine answers them: both recorder files, and the 10-06 log. */
const HIS_FILES: StopFileSource = {
  readRecorderFiles: () => Promise.resolve([
    { name: 'events-53196379-20261006.csv', text: RECORDER_20261006 },
    { name: 'events-53196379-20261008.csv', text: RECORDER_20261008 },
  ]),
  readTerminalLog: (_account, date) => Promise.resolve(date === '20261006' ? [...LOG_20261006] : null),
}

async function journal(files: StopFileSource = HIS_FILES) {
  fake = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(DEALS))
  })
  const source = connectorAt(`http://127.0.0.1:${String(await listenFetchable(fake))}`)
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, source, temp.db, undefined, files)
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: 53_196_379, opened_on: DAY, initial_balance_minor: 1_000_000 }))
  /** His 12:05 gold 0.01, as the sync wrote it on 10-08: the deal's figures, no stop, no target. */
  const card = createCard(temp.db, makeTradeCard(account.id, {
    day: DAY, occurred_at: '2026-10-06T12:05:33+03:30', mt5_ticket: GOLD_001, entry_price_scaled: 414_674,
    stop_price_scaled: null, target_price_scaled: null, volume_lots_hundredths: 1, commission_minor: -7, swap_minor: 0,
    mt5_broker_time: '2026-10-06T11:35:33', risk_input_mode: null, risk_pct_bp: null,
  }), { by: 'owner' })
  const preview = async (): Promise<DaySyncAnswer> =>
    (await (await app.request(`/api/terminal/day-sync?day=${DAY}&account=${account.id}`)).json()) as DaySyncAnswer
  const apply = (fingerprint: string | null, stopped: string[]) =>
    app.request('/api/terminal/day-sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: DAY, account: account.id, fingerprint, ticked: [], stopped }),
    })
  const stopsOf = (answer: DaySyncAnswer) => (answer.proposal?.ok === true ? answer.proposal.stops : [])
  return { app, account, card, preview, apply, stopsOf, read: (): Card | null => getCard(temp.db, card.id) }
}

describe('a card already written takes its stops', () => {
  it('writes "stop when set" from this terminal\'s log, its target, and the pair at close — and nothing else', async () => {
    const { preview, apply, stopsOf, read, card } = await journal()
    const seen = await preview()
    expect(stopsOf(seen).map((row) => row.ticket)).toEqual([GOLD_001])
    // 12:08:54 on his clock is 11:38:54 on the broker's: 3 min 21 s after the 11:35:33 entry.
    expect(stopsOf(seen)[0]).toMatchObject({ seconds_without_stop: 201, clock_assumed: false, keeps: [] })

    expect((await apply(seen.fingerprint, [GOLD_001])).status).toBe(201)
    expect(read()).toEqual({
      ...card,
      stop_price_scaled: 414_149, target_price_scaled: 415_199, stop_source: 'TERMINAL_LOG', stop_set_broker_time: '2026-10-06T11:38:54',
      close_stop_scaled: 414_149, close_target_scaled: 415_199, updated_at: read()?.updated_at,
    })
  })

  it('proposes nothing the second time', async () => {
    const { preview, apply, stopsOf } = await journal()
    const seen = await preview()
    await apply(seen.fingerprint, [GOLD_001])
    expect(stopsOf(await preview())).toEqual([])
  })

  it('writes nothing when he leaves the group unticked', async () => {
    const { preview, apply, read, card } = await journal()
    expect((await apply((await preview()).fingerprint, [])).status).toBe(201)
    expect(read()).toEqual(card)
  })
})

describe('a value he typed is never replaced', () => {
  it('keeps his stop and target byte for byte, names his stop, and fills only the blank pair at close', async () => {
    const { preview, apply, stopsOf, read, card } = await journal()
    const typed = updateCard(temp.db, card.id, { stop_price_scaled: 414_000, target_price_scaled: 415_500 }, AT, { by: 'owner' })
    const seen = await preview()
    expect(stopsOf(seen)[0]?.keeps).toEqual([
      { column: 'stop_price_scaled', typed: 414_000 },
      { column: 'target_price_scaled', typed: 415_500 },
    ])
    expect((await apply(seen.fingerprint, [GOLD_001])).status).toBe(201)
    expect(read()).toEqual({ ...typed, close_stop_scaled: 414_149, close_target_scaled: 415_199, updated_at: read()?.updated_at })
  })

  /**
   * The repository's own guard, below the engine: asked to write a stop over one he typed — the case the engine never
   * proposes, and the one a race between the preview and the write could — it writes nothing there.
   */
  it('is held by the write itself, not only by what the preview offers', async () => {
    const { card, read } = await journal()
    updateCard(temp.db, card.id, { stop_price_scaled: 414_000 }, AT, { by: 'owner' })
    fillStops(temp.db, {
      card_id: card.id, ticket: GOLD_001,
      values: { stop_price_scaled: 414_149, stop_source: 'TERMINAL_LOG', stop_set_broker_time: '2026-10-06T11:38:54', close_stop_scaled: 414_149 },
    }, AT, { by: 'sync' })
    expect(read()).toMatchObject({ stop_price_scaled: 414_000, stop_source: null, stop_set_broker_time: null, close_stop_scaled: 414_149 })
  })
})

describe('what is refused, or not offered', () => {
  it('is a 409 when he edits the card between the preview and the confirm', async () => {
    const { preview, apply, read, card } = await journal()
    const seen = await preview()
    updateCard(temp.db, card.id, { body: 'Long off the Asia low.' }, AT, { by: 'owner' })
    expect((await apply(seen.fingerprint, [GOLD_001])).status).toBe(409)
    expect(read()?.stop_source).toBeNull()
  })

  it('is a 409 when he deletes the card between the preview and the confirm', async () => {
    const { preview, apply, card } = await journal()
    const seen = await preview()
    deleteCard(temp.db, card.id, AT)
    expect((await apply(seen.fingerprint, [GOLD_001])).status).toBe(409)
    expect(getCard(temp.db, card.id)).toBeNull()
  })

  it('is a 400 for a stop ticket the preview did not offer', async () => {
    const { preview, apply } = await journal()
    expect((await apply((await preview()).fingerprint, ['DEAL:342074340'])).status).toBe(400)
  })

  it('offers no stop row when the recorder was not read — an older connector, or none', async () => {
    const { preview, stopsOf } = await journal(NO_STOP_FILES)
    const seen = await preview()
    expect(seen.proposal?.ok).toBe(true)
    expect(stopsOf(seen)).toEqual([])
  })
})

describe('a stop MetaTrader saw being set is not edited (the domain refusal)', () => {
  // Only `request` is needed — the whole app's type is deeper than TypeScript instantiates here (TS2589, FIELD-1E's routes).
  const patchStop = async (app: Pick<Hono, 'request'>, id: string, stop: number) =>
    app.request(`/api/cards/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stop_price_scaled: stop }) })

  it('refuses a patch that moves a recorded stop, and keeps it', async () => {
    const { app, preview, apply, read, card } = await journal()
    const seen = await preview()
    await apply(seen.fingerprint, [GOLD_001])
    const response = await patchStop(app, card.id, 414_000)
    expect(response.status).toBe(400)
    expect(((await response.json()) as { error: string }).error).toMatch(/recorded from this terminal's log/)
    expect(read()?.stop_price_scaled).toBe(414_149)
  })

  it('passes a patch that sends the recorded stop back unchanged, as the edit form does', async () => {
    const { app, preview, apply, card } = await journal()
    await apply((await preview()).fingerprint, [GOLD_001])
    expect((await patchStop(app, card.id, 414_149)).status).toBe(200)
  })

  it('leaves a stop he typed his to edit', async () => {
    const { app, card } = await journal()
    expect((await patchStop(app, card.id, 414_000)).status).toBe(200)
    expect((await patchStop(app, card.id, 413_900)).status).toBe(200)
  })

  it('refuses a request that sends a source at all', async () => {
    const { app, card } = await journal()
    const response = await app.request(`/api/cards/${card.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stop_price_scaled: 414_000, stop_source: 'RECORDER', stop_set_broker_time: '2026-10-06T11:38:54' }),
    })
    expect(response.status).toBe(400)
    expect(getCard(temp.db, card.id)?.stop_source).toBeNull()
  })
})
