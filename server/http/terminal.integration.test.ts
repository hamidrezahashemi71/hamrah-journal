import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { SpecComparison } from '../../shared/instrument-spec.ts'
import type { SpecReading } from '../../shared/schemas/instrument-spec.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import type { TerminalReading } from '../../shared/schemas/terminal.ts'
import * as instruments from '../repository/instruments.ts'
import { type TerminalSource } from '../terminal/connector.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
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

beforeEach(() => {
  temp = makeTempDb()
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
  await new Promise<void>((resolve) => { fake?.listen(0, '127.0.0.1', resolve) })
  return `http://127.0.0.1:${String((fake.address() as AddressInfo).port)}`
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
  currency_profit: 'USD',
  account_currency: 'USD',
  account_login: 53_196_379,
  tick_value_symmetric: true,
}

/** A broker that agrees with itself and with the seeded row — the only case a write is allowed. */
const AGREEING = { ...HIS_BROKER, value_per_unit_minor: 10000 }

/** A stand-in connector answering `/symbol`, counting what it was asked. */
async function fakeSymbols(status: number, body: unknown): Promise<{ url: string; asked: string[] }> {
  const asked: string[] = []
  fake = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (url.pathname !== '/symbol') {
      response.writeHead(404, { 'Content-Type': 'application/json' })
      response.end('{}')
      return
    }
    asked.push(url.searchParams.get('name') ?? '')
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(body))
  })
  await new Promise<void>((resolve) => { fake?.listen(0, '127.0.0.1', resolve) })
  return { url: `http://127.0.0.1:${String((fake.address() as AddressInfo).port)}`, asked }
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

/** The seeded row, as migration 0002 wrote it and as every test below starts with. */
function seeded() {
  const row = instruments.getInstrument(temp.db, 'XAUUSD')
  if (row === null) throw new Error('the migrated database seeds XAUUSD')
  return row
}

async function readInstruments(app: ReturnType<typeof appWith>) {
  const response = await app.request('/api/terminal/instruments')
  expect(response.status).toBe(200)
  return (await response.json()) as {
    connector_url: string | null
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

  it('reads a missing connector as absence, with nothing to compare', async () => {
    const { url } = await fakeSymbols(200, AGREEING)
    await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
    fake = null
    const answer = await readInstruments(appWith(sourceFor(url)))
    expect(gold(answer)?.reading).toEqual({ state: 'absent', reason: 'connector' })
    expect(gold(answer)?.comparison).toBeNull()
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
      `INSERT INTO instruments (symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
       VALUES ('EURUSD', 100, 10000, 1, 1, 'SEEDED', '2026-10-06T00:00:00+03:30', '2026-10-06T00:00:00+03:30')`,
    )
    const { url } = await fakeSymbols(200, { ...AGREEING, symbol: 'EURUSD' })
    const response = await appWith(sourceFor(url)).request('/api/terminal/instruments/XAUUSD/confirm', { method: 'POST' })

    expect(response.status).toBe(409)
    expect(seeded().value_source).toBe('SEEDED')
    expect(seeded().confirmed_login).toBeNull()
    // And nothing landed on the row the connector actually named, either.
    expect(instruments.getInstrument(temp.db, 'EURUSD')?.value_source).toBe('SEEDED')
  })

  it('is 404 for a symbol the journal does not hold', async () => {
    const { url } = await fakeSymbols(200, AGREEING)
    const response = await appWith(sourceFor(url)).request('/api/terminal/instruments/EURUSD/confirm', { method: 'POST' })
    expect(response.status).toBe(404)
  })
})
