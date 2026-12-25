import { Agent } from 'node:http'

import type { Plugin, ProxyOptions, UserConfig } from 'vite'

import base from '../../vite.config.ts'

/**
 * **The page's server in a test run: `vite.config.ts` itself, with a proxy that keeps its connections** (FLAKY-1's first
 * signature, D-1231). `pnpm dev:test` alone names this file; `pnpm dev`, the build and the app never read it.
 *
 * Without an agent Vite's proxy asks the API to close after every answer and hands that `Connection: close` to the browser,
 * so every `/api` request opens a new connection. Three kept traces of a save "the browser never sent" show the rest: the
 * static files beside it, on kept connections, never waited over 4 ms for one, the `/api` requests up to 387 ms, and the
 * save waited for its connection until the test gave up. The live journal has no proxy and keeps its connections: with the
 * agent a test run does too.
 *
 * **`timeout` is how long a connection may stand unused**, under the API's own 5 s (Node's default): the API
 * closes an idle connection, and a request sent on it at that moment is lost — a 502 with no body, or ECONNRESET, three times
 * in the gate of 2026-12-25. Node's agent follows the API's announced time only when it has a `timeout` of its own. An
 * answer that takes longer is not cut.
 *
 * **The run's other link has the same fault, and it is closed from this end** (`holdsConnections`): Playwright's own
 * requests (`page.request`, `route.fetch`) go through an agent with no `timeout`, which is not ours to set, and since the
 * answers stopped saying `close` it keeps its connections too. So the page's server never lets an idle one go: it lives as
 * long as the run.
 */
const agent = new Agent({ keepAlive: true, timeout: 4_000 })

const kept = (target: string | ProxyOptions): ProxyOptions => ({ ...(typeof target === 'string' ? { target } : target), agent })

const holdsConnections: Plugin = {
  name: 'hamrah-e2e-holds-connections',
  configureServer({ httpServer }) {
    if (httpServer !== null && 'keepAliveTimeout' in httpServer) httpServer.keepAliveTimeout = 0
  },
}

const config: UserConfig = {
  ...base,
  plugins: [...(base.plugins ?? []), holdsConnections],
  server: { ...base.server, proxy: Object.fromEntries(Object.entries(base.server?.proxy ?? {}).map(([prefix, target]) => [prefix, kept(target)])) },
}

export default config
