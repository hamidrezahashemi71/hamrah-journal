import { createServer, type Server } from 'node:http'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import { createAccount, getAccount } from '../repository/accounts.ts'
import { listOffsets } from '../repository/broker-clock-offsets.ts'
import { listCardsByDay } from '../repository/cards.ts'
import { DEALS, DEALS_CLOCK_STUCK } from '../test-support/deals-snapshot.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { createApp } from './app.ts'
import type { DaySyncAnswer } from './day-sync.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **An account linked to no login is linked from the sync, and then synced** (SYNC-1, D-442 item 1, D-244).
 *
 * The one-time question used to be the fill panel's. With that panel gone, the sync's own answer has to carry what the
 * question is worded from — the terminal's login and its broker — and the account's ordinary `PATCH` is still the one
 * write that links it. Through the real routes, against a stand-in connector serving his 2026-10-06.
 */

let temp: TempDb
let fake: Server | null = null
const originalTz = process.env.TZ

beforeAll(() => {
  process.env.TZ = 'Asia/Tehran' // which local day a deal falls on is his machine's (D-321)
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
const HIS_LOGIN = 53_196_379

async function journal(login: number | null, snapshot: DealsSnapshot = DEALS) {
  fake = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(snapshot))
  })
  const source = connectorAt(`http://127.0.0.1:${String(await listenFetchable(fake))}`)
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, source, temp.db)
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: login, opened_on: DAY, initial_balance_minor: 1_000_000 }))

  const preview = async (): Promise<DaySyncAnswer> =>
    (await (await app.request(`/api/terminal/day-sync?day=${DAY}&account=${account.id}`)).json()) as DaySyncAnswer
  const missing = async (): Promise<DaySyncAnswer> =>
    (await (await app.request(`/api/terminal/missing-sync?account=${account.id}`)).json()) as DaySyncAnswer
  const apply = (fingerprint: string | null, ticked: string[]) =>
    app.request('/api/terminal/day-sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: DAY, account: account.id, fingerprint, ticked }),
    })
  /** The account's own route — the one write that links it, from the sync's question or from the account form. */
  const link = (id: string, mt5_account_number: number) =>
    app.request(`/api/accounts/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mt5_account_number }),
    })
  return { account, preview, missing, apply, link }
}

describe('an account linked to no login', () => {
  it('is refused as unbound, and the answer names the login and the broker the question asks about', async () => {
    const { preview, missing } = await journal(null)
    for (const answer of [await preview(), await missing()]) {
      expect(answer.proposal).toEqual({ ok: false, refusal: { reason: 'binding', binding: 'unbound' } })
      expect(answer.reading).toEqual({ state: 'present', account: { number: HIS_LOGIN, company: 'Alpari' } })
    }
  })

  it('writes nothing while it is unbound, even with a confirm that names real deals', async () => {
    const { account, preview, apply } = await journal(null)
    const seen = await preview()
    expect((await apply(seen.fingerprint, ['DEAL:341997839'])).status).toBe(409)
    expect(listCardsByDay(temp.db, account.id, DAY)).toEqual([])
    expect(getAccount(temp.db, account.id)?.mt5_account_number).toBeNull()
  })

  it('is linked through the account’s own route, and the next preview is the sync — one confirm writes it', async () => {
    const { account, preview, apply, link } = await journal(null)
    expect((await preview()).proposal?.ok).toBe(false)

    expect((await link(account.id, HIS_LOGIN)).status).toBe(200)

    const seen = await preview()
    if (seen.proposal?.ok !== true) throw new Error(`expected a proposal, got ${JSON.stringify(seen.proposal)}`)
    expect(seen.proposal.rows.filter((row) => row.ticket.startsWith('DEAL:'))).toHaveLength(5)
    expect((await apply(seen.fingerprint, ['DEAL:341997839', 'DEAL:342001982'])).status).toBe(201)
    expect(listCardsByDay(temp.db, account.id, DAY).map((card) => card.mt5_ticket)).toEqual(['DEAL:341997839', 'DEAL:342001982'])
  })

  /** D-256: the terminal changed logins since he last looked, and the one it is on now is another account's. */
  it('cannot be linked to a login another account holds: the refusal names that account, and nothing changes', async () => {
    const { account, preview, link } = await journal(null)
    createAccount(temp.db, makeAccount({ name: 'Holder', mt5_account_number: HIS_LOGIN }))

    const refused = await link(account.id, HIS_LOGIN)
    expect(refused.ok).toBe(false)
    expect(((await refused.json()) as { error: string }).error).toContain(`${String(HIS_LOGIN)} is already linked to "Holder"`)
    expect(getAccount(temp.db, account.id)?.mt5_account_number).toBeNull()
    expect((await preview()).proposal).toEqual({ ok: false, refusal: { reason: 'binding', binding: 'unbound' } })
  })

  /**
   * **The one place "the sync continues" is not true** (D-442 item 3, accepted): an unbound account has no measurement
   * stored — none is kept for a login the account does not hold (D-347) — so a first link made while the market is
   * closed ends in the clock refusal, until one read with the market open.
   */
  it('linked while the market is closed, it is linked and then refused for the clock, not for the binding', async () => {
    const { account, preview, link } = await journal(null, DEALS_CLOCK_STUCK)
    await preview()
    expect(listOffsets(temp.db, account.id)).toEqual([])

    expect((await link(account.id, HIS_LOGIN)).status).toBe(200)
    expect((await preview()).proposal).toMatchObject({ ok: false, refusal: { reason: 'clock', clock: 'quote-not-advancing' } })
    expect(listOffsets(temp.db, account.id), 'a clock that was not measured is not kept').toEqual([])
  })
})

describe('an account linked to another login', () => {
  it('is refused as mismatched, and the answer names the login the terminal is on', async () => {
    const { preview, missing } = await journal(53_080_421)
    for (const answer of [await preview(), await missing()]) {
      expect(answer.proposal).toEqual({ ok: false, refusal: { reason: 'binding', binding: 'mismatched' } })
      expect(answer.reading).toEqual({ state: 'present', account: { number: HIS_LOGIN, company: 'Alpari' } })
    }
  })
})

describe('an account linked to the terminal’s login', () => {
  it('says so in the same place, beside the proposal', async () => {
    const { preview } = await journal(HIS_LOGIN)
    const answer = await preview()
    expect(answer.proposal?.ok).toBe(true)
    expect(answer.reading).toEqual({ state: 'present', account: { number: HIS_LOGIN, company: 'Alpari' } })
  })
})
