import { createServer } from 'node:http'

import type { TerminalSource } from '../terminal/connector.ts'
import { listenFetchable } from './fetchable-port.ts'
import { connectorAt } from './terminal-source.ts'

/**
 * **A stand-in connector that answers each of its three reads separately** (INSTR-1).
 *
 * Since migration 0027 a route about an instrument makes more than one read: `/snapshot` or `/symbol` says which login
 * the terminal is on — and so whose definition is in question — and `/deals` is read only when the terminal's two
 * derivations of the multiplier differ. The older stand-ins answer every path with one body, which cannot say "the
 * specification is from one login and the history from another", and cannot show that a read was never made.
 *
 * A real HTTP server on loopback, read through the real `createTerminalSource` (`connectorAt`), for the reason the
 * other stand-ins give: the parsing and the absent/unreadable/refused mapping are the code under test too.
 */

/** What one path answers. A missing path is a 404, as the real connector's is. */
export interface FakeAnswer {
  readonly status?: number
  readonly body: unknown
}

export interface FakeRoutes {
  readonly snapshot?: FakeAnswer
  /** By the symbol asked for, so an echo of another symbol is something a test writes on purpose. */
  readonly symbol?: (name: string) => FakeAnswer
  readonly deals?: FakeAnswer
}

export interface FakeConnector {
  readonly url: string
  readonly source: TerminalSource
  /** Every request it was sent, in order: `snapshot`, `symbol XAUUSD`, `deals`. What was never asked is not here. */
  readonly asked: string[]
  close(): Promise<void>
}

export async function fakeConnector(routes: FakeRoutes): Promise<FakeConnector> {
  const asked: string[] = []
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    const answer = answerFor(routes, url, asked)
    response.writeHead(answer.status ?? 200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(answer.body))
  })
  const port = await listenFetchable(server)
  const url = `http://127.0.0.1:${String(port)}`
  return {
    url,
    source: connectorAt(url),
    asked,
    close: () => new Promise<void>((resolve) => { server.close(() => { resolve() }) }),
  }
}

const NOT_SERVED: FakeAnswer = { status: 404, body: { ok: false, error: 'the stand-in connector does not serve this path' } }

function answerFor(routes: FakeRoutes, url: URL, asked: string[]): FakeAnswer {
  if (url.pathname === '/snapshot') {
    asked.push('snapshot')
    return routes.snapshot ?? NOT_SERVED
  }
  if (url.pathname === '/symbol') {
    const name = url.searchParams.get('name') ?? ''
    asked.push(`symbol ${name}`)
    return routes.symbol?.(name) ?? NOT_SERVED
  }
  if (url.pathname === '/deals') {
    asked.push('deals')
    return routes.deals ?? NOT_SERVED
  }
  return NOT_SERVED
}
