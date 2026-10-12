import { createServer, type Server } from 'node:http'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { SpecComparison } from '../../shared/instrument-spec.ts'
import type { SpecReading } from '../../shared/schemas/instrument-spec.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import type { TerminalReading } from '../../shared/schemas/terminal.ts'
import { createAccount } from '../repository/accounts.ts'
import * as instruments from '../repository/instruments.ts'
import { type TerminalSource } from '../terminal/connector.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { ALPARI_READING } from '../test-support/instrument-row.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { createApp } from './app.ts'
import { mountTerminal } from './terminal.ts'

/**
 * `GET /api/terminal` through the real app and real `fetch`, against a real local HTTP server standing in for the
 * connector (day 16). That nothing else in the journal can read it is `terminal-isolation.test.ts` (D-241).
 */

let temp: TempDb
let fake: Server | null = null
/**
 * **The journal account linked to the login the stand-in terminal is on** (INSTR-1, migration 0027). The instrument
 * routes no longer read a global table: they read the definitions of the account bound to the terminal's login, so
 * every test below about them needs that account — and a terminal on a login nothing is linked to shows nothing.
 */
let account: string
const HIS_LOGIN = 53_196_379

beforeEach(() => {
  temp = makeTempDb()
  account = createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: HIS_LOGIN })).id
})

afterEach(async () => {
  temp.cleanup()
  if (fake !== null) await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
  fake = null
})

/** The instant the confirm route writes, pinned so a test reads it rather than believing it. */
const AT = new Date('2026-10-06T14:45:00+03:30')

function appWith(source: TerminalSource) {
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, source, temp.db, () => AT)
  return app
}

/** A stand-in connector answering `/snapshot` with a fixed status and body. */
async function fakeConnector(status: number, body: unknown): Promise<string> {
  fake = createServer((request, response) => {
    response.writeHead(request.url === '/snapshot' ? status : 404, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(body))
  })
  const port = await listenFetchable(fake)
  return `http://127.0.0.1:${String(port)}`
}

/**
 * Alpari's XAUUSD **as his terminal really answered on 2026-10-06, login 53196379**: the tick pair
 * derives 1000 and the contract size derives 10000. Keep these numbers (`shared/instrument-spec.test.ts`,
 * D-259).
 */
const HIS_BROKER = {
  symbol: 'XAUUSD',
  price_scale: 100,
  value_per_unit_minor: 1000,
  contract_value_per_unit_minor: 10000,
  lot_step: 1,
  min_lot: 1,
  ...ALPARI_READING,
  currency_profit: 'USD',
  account_currency: 'USD',
  account_login: 53_196_379,
  tick_value_symmetric: true,
}

/** A broker that agrees with itself and with the seeded row — the only case a write is allowed. */
const AGREEING = { ...HIS_BROKER, value_per_unit_minor: 10000 }

/** The terminal logged in to his account: what `/snapshot` says, which is how a route learns whose definitions to read. */
const LOGGED_IN = { status: 200, body: { ...SNAPSHOT, account: { ...SNAPSHOT.account, number: HIS_LOGIN } } }

/**
 * A stand-in connector answering `/symbol`, counting what it was asked — and `/snapshot`, since 0027, because the
 * routes ask which login the terminal is on before they read a definition.
 */
async function fakeSymbols(status: number, body: unknown, snapshot: { status: number; body: unknown } = LOGGED_IN): Promise<{ url: string; asked: string[] }> {
  const asked: string[] = []
  fake = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (url.pathname === '/snapshot') {
      response.writeHead(snapshot.status, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(snapshot.body))
      return
    }
    if (url.pathname !== '/symbol') {
      response.writeHead(404, { 'Content-Type': 'application/json' })
      response.end('{}')
      return
    }
    asked.push(url.searchParams.get('name') ?? '')
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(body))
  })
  const port = await listenFetchable(fake)
  return { url: `http://127.0.0.1:${String(port)}`, asked }
}

function sourceFor(url: string): TerminalSource {
  return connectorAt(url)
}

async function readTerminal(app: ReturnType<typeof appWith>) {
  const response = await app.request('/api/terminal')
  expect(response.status).toBe(200)
  return (await response.json()) as { connector_url: string | null; reading: TerminalReading }
}

describe('GET /api/terminal', () => {
  it('shows a running connector’s snapshot, and says where it read it from', async () => {
    const url = await fakeConnector(200, SNAPSHOT)
    expect(await readTerminal(appWith(connectorAt(url)))).toEqual({
      connector_url: url,
      reading: { state: 'present', snapshot: SNAPSHOT },
    })
  })

  it('reads a connector with no terminal behind it as absence', async () => {
    const url = await fakeConnector(503, { ok: false, reason: 'terminal', error: 'not running' })
    expect((await readTerminal(appWith(connectorAt(url)))).reading).toEqual({ state: 'absent', reason: 'terminal' })
  })

  it('reads a port nothing serves as absence of the connector — a normal answer, not an error', async () => {
    const url = await fakeConnector(200, SNAPSHOT)
    await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
    fake = null
    expect((await readTerminal(appWith(connectorAt(url)))).reading).toEqual({ state: 'absent', reason: 'connector' })
  })

  it('reads a malformed snapshot as unreadable, never as absent', async () => {
    const url = await fakeConnector(200, { ...SNAPSHOT, orders: [{ ...SNAPSHOT.orders[0], entry_scaled: 4394.12 }] })
    expect((await readTerminal(appWith(connectorAt(url)))).reading.state).toBe('unreadable')
  })

  it('answers nothing but GET', async () => {
    const app = appWith(connectorAt(await fakeConnector(200, SNAPSHOT)))
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect((await app.request('/api/terminal', { method })).status).toBe(404)
    }
  })
})

/** His account's XAUUSD definition — the figures migration 0002 seeded, as every test below starts with. */
function seeded() {
  const row = instruments.getInstrument(temp.db, account, 'XAUUSD')
  if (row === null) throw new Error('the fixture database gives the account XAUUSD')
  return row
}

async function readInstruments(app: ReturnType<typeof appWith>) {
  const response = await app.request('/api/terminal/instruments')
  expect(response.status).toBe(200)
  return (await response.json()) as {
    connector_url: string | null
    account: { id: string; name: string } | null
    instruments: { instrument: Instrument; reading: SpecReading; comparison: SpecComparison | null }[]
  }
}

/**
 * XAUUSD's entry, found by name. Since day 22 the table holds US30 too, listed first (`ORDER BY symbol`),
 * and every fake below answers as gold — so `[0]` would be US30 being compared against gold's figures.
 */
function gold(answer: Awaited<ReturnType<typeof readInstruments>>) {
  return answer.instruments.find((entry) => entry.instrument.symbol === 'XAUUSD')
}

describe('GET /api/terminal/instruments', () => {
  it('sets his broker’s specification beside the journal’s row, and refuses it', async () => {
    const { url, asked } = await fakeSymbols(200, HIS_BROKER)
    const answer = await readInstruments(appWith(sourceFor(url)))

    // One read per row, in the table's order — US30 joined on day 22 (migration 0013).
    expect(asked).toEqual(['US30', 'XAUUSD'])
    // Whose definitions these are: the account linked to the login the terminal is on (0027).
    expect(answer.account).toEqual({ id: account, name: 'Alpari_Demo_2' })
    expect(answer.instruments.map((entry) => entry.instrument.account_id)).toEqual([account, account])
    const only = gold(answer)
    expect(only?.instrument.value_source).toBe('SEEDED')
    expect(only?.comparison?.verdict).toBe('refused')
    expect(only?.comparison?.refusals).toEqual([
      { reason: 'contract-size-disagrees', fromTickValue: 1000, fromContractSize: 10000 },
    ])
  })

  it('confirms nothing by reading — the row is untouched afterwards', async () => {
    const { url } = await fakeSymbols(200, AGREEING)
    await readInstruments(appWith(sourceFor(url)))
    expect(seeded().value_source).toBe('SEEDED')
  })

  it('reads a conversion the broker’s numbers made impossible as a refusal, not a defect', async () => {
    const { url } = await fakeSymbols(502, { ok: false, reason: 'conversion', error: 'volume 0.001 lots is not a whole hundredth of a lot' })
    const answer = await readInstruments(appWith(sourceFor(url)))
    expect(gold(answer)?.reading).toEqual({
      state: 'refused',
      detail: 'volume 0.001 lots is not a whole hundredth of a lot',
    })
  })

  it('still reads a genuine fault as unreadable', async () => {
    const { url } = await fakeSymbols(502, { ok: false, error: 'symbol_info unavailable' })
    expect(answer_state(await readInstruments(appWith(sourceFor(url))))).toBe('unreadable')
  })

  /**
   * **A reply about a different symbol is a defect, not a difference** (`data-integrity-reviewer`, day 19).
   *
   * This path had never been driven: every fake reading echoed `XAUUSD`, so nothing proved what happens
   * when the connector answers about something else. It must not compare, and above all must not leave a
   * route able to stamp a confirmation onto a row whose own figures were never the ones checked.
   */
  it('refuses a specification for a symbol it did not ask about', async () => {
    const { url, asked } = await fakeSymbols(200, { ...AGREEING, symbol: 'XAUUSD.m' })
    const answer = await readInstruments(appWith(sourceFor(url)))

    expect(asked).toEqual(['US30', 'XAUUSD'])
    expect(gold(answer)?.reading).toEqual({
      state: 'unreadable',
      detail: 'asked about XAUUSD and the connector answered about XAUUSD.m',
    })
    expect(gold(answer)?.comparison).toBeNull()
  })

  /**
   * **Rewritten in INSTR-1.** With no connector this route used to list the global rows, each reading
   * `absent / connector` with a null comparison. Whose definitions to list is now learned FROM the terminal, so with
   * no terminal there is no account and no row: the answer is empty, and `GET /api/terminal` is what says why.
   */
  it('reads a missing connector as no account and no definitions — there is nobody’s to show', async () => {
    const { url } = await fakeSymbols(200, AGREEING)
    await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
    fake = null
    expect(await readInstruments(appWith(sourceFor(url)))).toEqual({ connector_url: url, account: null, instruments: [] })
  })

  /** The specification read alone failing is still each row's own answer: the account is known, the rows are listed. */
  it('reads a terminal that stops answering about symbols as absence on every row, beside the account', async () => {
    const { url } = await fakeSymbols(503, { ok: false, reason: 'terminal', error: 'not running' })
    const answer = await readInstruments(appWith(sourceFor(url)))
    expect(answer.account?.id).toBe(account)
    expect(answer.instruments.map((entry) => [entry.instrument.symbol, entry.reading, entry.comparison])).toEqual([
      ['US30', { state: 'absent', reason: 'terminal' }, null],
      ['XAUUSD', { state: 'absent', reason: 'terminal' }, null],
    ])
  })

  /** A terminal on a login no journal account is linked to: nothing of any account's is shown, and nothing is asked. */
  it('shows nothing for a terminal logged in to an account the journal does not know', async () => {
    const stranger = { status: 200, body: { ...SNAPSHOT, account: { ...SNAPSHOT.account, number: 96_938 } } }
    const { url, asked } = await fakeSymbols(200, AGREEING, stranger)
    expect(await readInstruments(appWith(sourceFor(url)))).toEqual({ connector_url: url, account: null, instruments: [] })
    expect(asked).toEqual([])
  })

  /**
   * **One account's, never another's** (INSTR-1). A second account defines XAUUSD at three decimals — synthetic, the
   * second broker's shape. The terminal is on his login, so only his two rows are read and compared.
   */
  it('lists the definitions of the terminal’s own account, and none of another account’s', async () => {
    const other = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
    temp.db.prepare(`UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'`).run(other)
    const { url } = await fakeSymbols(200, AGREEING)
    const answer = await readInstruments(appWith(sourceFor(url)))

    expect(answer.instruments.map((entry) => [entry.instrument.account_id, entry.instrument.symbol, entry.instrument.price_scale])).toEqual([
      [account, 'US30', 10],
      [account, 'XAUUSD', 100],
    ])
    expect(gold(answer)?.comparison?.verdict).toBe('confirmable')
  })
})

function answer_state(answer: { instruments: { reading: SpecReading }[] }): string {
  return answer.instruments[0]?.reading.state ?? 'none'
}

describe('POST /api/terminal/instruments/:symbol/confirm', () => {
  it('refuses his broker with 409, and writes nothing', async () => {
    const { url } = await fakeSymbols(200, HIS_BROKER)
    const response = await appWith(sourceFor(url)).request('/api/terminal/instruments/XAUUSD/confirm', { method: 'POST' })

    expect(response.status).toBe(409)
    expect(seeded().value_source).toBe('SEEDED')
  })

  it('records the source when the broker agrees, and changes no figure', async () => {
    const before = seeded()
    const { url } = await fakeSymbols(200, AGREEING)
    const response = await appWith(sourceFor(url)).request('/api/terminal/instruments/XAUUSD/confirm', { method: 'POST' })

    expect(response.status).toBe(200)
    const after = seeded()
    expect(after.value_source).toBe('MT5')
    expect(after.updated_at).toBe('2026-10-06T14:45:00+03:30')
    // The whole point: the label moved and not one number did.
    expect({
      ...after,
      value_source: before.value_source,
      confirmed_login: before.confirmed_login,
      updated_at: before.updated_at,
    }).toEqual(before)
  })

  /**
   * **The login is taken from the reading that was just judged, never from a second call.** He switches
   * logins between sessions — that is how D-256 was found — so a login fetched separately could name a
   * terminal other than the one these figures were compared against.
   */
  it('records the login the specification was read from', async () => {
    const { url } = await fakeSymbols(200, { ...AGREEING, account_login: 53_196_379 })
    await appWith(sourceFor(url)).request('/api/terminal/instruments/XAUUSD/confirm', { method: 'POST' })

    expect(seeded().confirmed_login).toBe(53_196_379)
  })

  /**
   * **The client is never the authority.** The screen's verdict came from a read that is already seconds
   * old; the figure at stake multiplies the money at risk on every card. So the route re-reads, and a
   * terminal that has since changed its mind refuses even though the caller asked confidently.
   */
  it('re-reads the terminal rather than trusting the caller', async () => {
    const { url, asked } = await fakeSymbols(200, HIS_BROKER)
    const response = await appWith(sourceFor(url)).request('/api/terminal/instruments/XAUUSD/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ verdict: 'confirmable' }),
    })

    expect(asked).toEqual(['XAUUSD'])
    expect(response.status).toBe(409)
    expect(seeded().value_source).toBe('SEEDED')
  })

  it('will not confirm from a terminal that is not there', async () => {
    const { url } = await fakeSymbols(503, { ok: false, reason: 'terminal', error: 'not running' })
    const response = await appWith(sourceFor(url)).request('/api/terminal/instruments/XAUUSD/confirm', { method: 'POST' })
    expect(response.status).toBe(409)
    expect(seeded().value_source).toBe('SEEDED')
  })

  /**
   * **The mismatch that actually bites, on the writing path** (`data-integrity-reviewer`, day 19).
   *
   * A reply naming a symbol the journal does *not* hold was already refused, by the unknown-instrument
   * route — so it proves nothing about this guard. The dangerous shape is a reply naming a **different row
   * that does exist**: the verdict would then be computed from *that* row's agreement and the confirmation
   * stamped onto the row that was asked about. So this test adds a second instrument whose figures the
   * reply matches, which is the only arrangement in which the old code would have written.
   *
   * Red-proofed: with the symbol check removed, this confirms XAUUSD off EURUSD's agreement.
   */
  it('will not confirm one instrument from another instrument’s specification', async () => {
    temp.db.exec(
      `INSERT INTO instruments (account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
       VALUES ('${account}', 'EURUSD', 100, 10000, 1, 1, 'SEEDED', '2026-10-06T00:00:00+03:30', '2026-10-06T00:00:00+03:30')`,
    )
    const { url } = await fakeSymbols(200, { ...AGREEING, symbol: 'EURUSD' })
    const response = await appWith(sourceFor(url)).request('/api/terminal/instruments/XAUUSD/confirm', { method: 'POST' })

    expect(response.status).toBe(409)
    expect(seeded().value_source).toBe('SEEDED')
    expect(seeded().confirmed_login).toBeNull()
    // And nothing landed on the row the connector actually named, either.
    expect(instruments.getInstrument(temp.db, account, 'EURUSD')?.value_source).toBe('SEEDED')
  })

  /**
   * **The account is the terminal's, and a confirmation never lands on another's** (INSTR-1). Two accounts hold the
   * same XAUUSD figures; the terminal is on his login. His row is confirmed and the other account's is untouched.
   */
  it('confirms the definition of the account the terminal is logged in to, and no other account’s', async () => {
    const other = createAccount(temp.db, makeAccount({ name: 'second Alpari', mt5_account_number: 53_080_421 })).id
    const { url } = await fakeSymbols(200, AGREEING)
    const response = await appWith(sourceFor(url)).request('/api/terminal/instruments/XAUUSD/confirm', { method: 'POST' })

    expect(response.status).toBe(200)
    expect(seeded()).toMatchObject({ value_source: 'MT5', confirmed_login: HIS_LOGIN })
    expect(instruments.getInstrument(temp.db, other, 'XAUUSD')).toMatchObject({ value_source: 'SEEDED', confirmed_login: null })
  })

  /** No account is linked to the login the terminal is on: there is no definition to confirm, and none is touched. */
  it('is 404 on a terminal logged in to an account the journal does not know, and writes nothing', async () => {
    const stranger = { status: 200, body: { ...SNAPSHOT, account: { ...SNAPSHOT.account, number: 96_938 } } }
    const { url, asked } = await fakeSymbols(200, { ...AGREEING, account_login: 96_938 }, stranger)
    const response = await appWith(sourceFor(url)).request('/api/terminal/instruments/XAUUSD/confirm', { method: 'POST' })

    expect(response.status).toBe(404)
    expect(asked).toEqual([])
    expect(seeded()).toMatchObject({ value_source: 'SEEDED', confirmed_login: null })
  })

  /**
   * The account comes from `/snapshot` and the figures from `/symbol` — two calls, and he switches logins between
   * sessions. A specification that names another login than the account's is refused, agreeing figures or not.
   */
  it('refuses a specification read from another login than the one the account was found by', async () => {
    const { url } = await fakeSymbols(200, { ...AGREEING, account_login: 53_080_421 })
    const response = await appWith(sourceFor(url)).request('/api/terminal/instruments/XAUUSD/confirm', { method: 'POST' })

    expect(response.status).toBe(409)
    expect(((await response.json()) as { error: string }).error).toBe('the terminal changed login while it was being read')
    expect(seeded()).toMatchObject({ value_source: 'SEEDED', confirmed_login: null })
  })

  it('is 404 for a symbol the journal does not hold', async () => {
    const { url } = await fakeSymbols(200, AGREEING)
    const response = await appWith(sourceFor(url)).request('/api/terminal/instruments/EURUSD/confirm', { method: 'POST' })
    expect(response.status).toBe(404)
  })
})
