import { createServer } from 'node:http'

import type { Exchange } from '../sim/recording.ts'
import { listenFetchable } from './fetchable-port.ts'

/**
 * **A test-only replay connector that serves one recording** (SIM-0) — the stand-in `replay-contract.test.ts` runs the
 * contract against until SIM-1's Python replay exists, and the shape of what replaces it: a URL, and a clock the test
 * sets.
 *
 * At clock `T` a request is answered with the latest recorded answer to the **same path and query** whose own clock is
 * not after `T`, status and body verbatim. A request never recorded, or recorded only later than `T`, is a 404 — what
 * the real connector says of a path it does not serve. A real loopback server, for `fake-connector.ts`'s reason: the
 * transport is part of what is under test.
 */
export interface ReplayStub {
  readonly url: string
  setClock(clockUnix: number): void
  close(): Promise<void>
}

export async function replayStub(exchanges: readonly Exchange[]): Promise<ReplayStub> {
  let clock = 0
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    const answer = exchanges
      .filter((exchange) => exchange.path === url.pathname && exchange.query === url.search && (exchange.clock_unix ?? Infinity) <= clock)
      .at(-1)
    response.writeHead(answer?.status ?? 404, { 'Content-Type': 'application/json' })
    response.end(answer?.body ?? JSON.stringify({ ok: false, error: `nothing recorded for ${url.pathname}${url.search} by ${String(clock)}` }))
  })
  const port = await listenFetchable(server)
  return {
    url: `http://127.0.0.1:${String(port)}`,
    setClock: (clockUnix) => { clock = clockUnix },
    close: () => new Promise<void>((resolve) => { server.close(() => { resolve() }) }),
  }
}
