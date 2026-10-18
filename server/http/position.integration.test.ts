import { createServer, type Server } from 'node:http'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { PositionAnswer } from '../../shared/live-position.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { LivePosition, LiveSnapshot } from '../../shared/schemas/live.ts'
import { createAccount } from '../repository/accounts.ts'
import { createLiveSource } from '../terminal/live-source.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **The position route, through the real adapter and a stand-in connector on loopback** (FIELD-1B, D-579).
 *
 * What only this file can hold: that the route reads the terminal through `GET /live` alone; that a terminal on
 * another login, a symbol the account does not define and one at another scale are each `absent` — never another
 * account's position shown; that a ticket the terminal no longer holds is `closed`; and — the rule of the feature —
 * that **nothing is written**: every table is the same after five reads as before one.
 *
 * Red-proofs, each a mutation of `position.ts` or `live-position.ts` run against this file alone, each red: the login
 * not compared; the scale not compared; a missing ticket answered `absent` (so the card would poll on for ever); the
 * terminal asked for an account linked to no login.
 */
const NOW = new Date('2026-10-18T09:00:00Z')
const LOGIN = 96_938
const GOLD_POSITION: LivePosition = {
  ticket: 'POSITION:14178684', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 50, price_scale: 100,
  entry_scaled: 415_000, stop_scaled: 415_000, target_scaled: 418_000, profit_minor: 12_500, swap_minor: -40, opened_broker_time_unix: 1_791_000_000,
}
const SNAPSHOT: LiveSnapshot = { account: { number: LOGIN, currency: 'USD', balance_minor: 10_000_000, equity_minor: 10_012_500 }, positions: [GOLD_POSITION] }

let temp: TempDb
let fake: Server | null = null
let asked: string[]

beforeEach(() => {
  temp = makeTempDb()
  asked = []
})
afterEach(async () => {
  temp.cleanup()
  if (fake !== null) await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
  fake = null
})

async function journal(answer: { status?: number; body: unknown } | null) {
  let url = 'http://127.0.0.1:9' // the discard port: nothing answers there
  if (answer !== null) {
    fake = createServer((request, response) => {
      asked.push(request.url ?? '')
      response.writeHead(answer.status ?? 200, { 'Content-Type': 'application/json' })
      response.end(typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body))
    })
    url = `http://127.0.0.1:${String(await listenFetchable(fake))}`
  }
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => NOW })
  mountTerminal(app, connectorAt(url), temp.db, () => NOW, undefined, undefined, undefined, createLiveSource(url))

  const account = (more: Partial<Account> = {}): Account => createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: LOGIN, ...more }))
  const positionOf = async (accountId: string, number = '14178684') => {
    const response = await app.request(`/api/terminal/position/${number}?account=${accountId}`)
    return { status: response.status, body: (await response.json()) as PositionAnswer }
  }
  return { account, positionOf }
}

describe('GET /api/terminal/position/:number', () => {
  it('answers the position as the terminal holds it now: its stop, the volume still open, its swap', async () => {
    const { account, positionOf } = await journal({ body: SNAPSHOT })
    expect(await positionOf(account().id)).toEqual({
      status: 200,
      body: {
        state: 'open', symbol: 'XAUUSD', direction: 'LONG', price_scale: 100, entry_scaled: 415_000, stop_scaled: 415_000,
        target_scaled: 418_000, volume_lots_hundredths: 50, swap_minor: -40,
      },
    })
    expect(asked).toEqual(['/live'])
  })

  it('writes nothing, however often it is asked', async () => {
    const { account, positionOf } = await journal({ body: SNAPSHOT })
    const his = account()
    const everything = (): string => JSON.stringify(
      (temp.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[])
        .map(({ name }) => [name, temp.db.prepare(`SELECT * FROM ${name}`).all()]),
    )
    const before = everything()

    for (let asking = 0; asking < 5; asking += 1) await positionOf(his.id)
    expect(everything()).toBe(before)
  })

  it('is closed once the terminal on his login holds no such ticket', async () => {
    const { account, positionOf } = await journal({ body: { ...SNAPSHOT, positions: [] } })
    expect((await positionOf(account().id)).body).toEqual({ state: 'closed' })
  })

  it.each([
    ['a terminal logged in to another account', { body: { ...SNAPSHOT, account: { ...SNAPSHOT.account, number: 53_196_379 } } }, 'other-account'],
    ['a symbol the account does not define', { body: { ...SNAPSHOT, positions: [{ ...GOLD_POSITION, symbol: 'ZZZ999' }] } }, 'undefined-symbol'],
    ['a symbol held at another scale than the account defines it', { body: { ...SNAPSHOT, positions: [{ ...GOLD_POSITION, price_scale: 1000, entry_scaled: 4_150_000, stop_scaled: 4_150_000, target_scaled: 4_180_000 }] } }, 'scale'],
    ['no terminal', { status: 503, body: { ok: false, reason: 'terminal' } }, 'terminal'],
    ['a connector from before /live existed', { status: 404, body: { ok: false } }, 'route'],
    ['an answer of another shape', { body: { positions: 'none' } }, 'unreadable'],
  ] as const)('is absent, and still a 200, for %s', async (_label, answer, reason) => {
    const { account, positionOf } = await journal(answer)
    expect(await positionOf(account().id)).toEqual({ status: 200, body: { state: 'absent', reason } })
  })

  it('is absent with no connector at all', async () => {
    const { account, positionOf } = await journal(null)
    expect((await positionOf(account().id)).body).toEqual({ state: 'absent', reason: 'connector' })
  })

  it('does not ask the terminal for an account linked to no login', async () => {
    const { account, positionOf } = await journal({ body: SNAPSHOT })
    expect((await positionOf(account({ mt5_account_number: null }).id)).body).toEqual({ state: 'absent', reason: 'other-account' })
    expect(asked).toEqual([])
  })

  it('refuses a ticket that is not a number, and an account the journal does not hold', async () => {
    const { account, positionOf } = await journal({ body: SNAPSHOT })
    expect((await positionOf(account().id, 'abc')).status).toBe(400)
    expect((await positionOf('00000000-0000-4000-8000-000000000000')).status).toBe(404)
  })
})
