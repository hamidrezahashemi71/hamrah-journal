import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { TerminalReading } from '../../shared/schemas/terminal.ts'
import { createTerminalSource, type TerminalSource } from '../terminal/connector.ts'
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

function appWith(source: TerminalSource) {
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, source)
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

async function readTerminal(app: ReturnType<typeof appWith>) {
  const response = await app.request('/api/terminal')
  expect(response.status).toBe(200)
  return (await response.json()) as { connector_url: string | null; reading: TerminalReading }
}

describe('GET /api/terminal', () => {
  it('shows a running connector’s snapshot, and says where it read it from', async () => {
    const url = await fakeConnector(200, SNAPSHOT)
    expect(await readTerminal(appWith(createTerminalSource(url)))).toEqual({
      connector_url: url,
      reading: { state: 'present', snapshot: SNAPSHOT },
    })
  })

  it('reads a connector with no terminal behind it as absence', async () => {
    const url = await fakeConnector(503, { ok: false, reason: 'terminal', error: 'not running' })
    expect((await readTerminal(appWith(createTerminalSource(url)))).reading).toEqual({ state: 'absent', reason: 'terminal' })
  })

  it('reads a port nothing serves as absence of the connector — a normal answer, not an error', async () => {
    const url = await fakeConnector(200, SNAPSHOT)
    await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
    fake = null
    expect((await readTerminal(appWith(createTerminalSource(url)))).reading).toEqual({ state: 'absent', reason: 'connector' })
  })

  it('reads a malformed snapshot as unreadable, never as absent', async () => {
    const url = await fakeConnector(200, { ...SNAPSHOT, orders: [{ ...SNAPSHOT.orders[0], entry_scaled: 4394.12 }] })
    expect((await readTerminal(appWith(createTerminalSource(url)))).reading.state).toBe('unreadable')
  })

  it('answers nothing but GET', async () => {
    const app = appWith(createTerminalSource(await fakeConnector(200, SNAPSHOT)))
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect((await app.request('/api/terminal', { method })).status).toBe(404)
    }
  })
})
