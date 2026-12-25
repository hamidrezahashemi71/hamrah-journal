import { Agent } from 'node:http'

import type { ProxyOptions, UserConfig } from 'vite'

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
 */
const agent = new Agent({ keepAlive: true })

const kept = (target: string | ProxyOptions): ProxyOptions => ({ ...(typeof target === 'string' ? { target } : target), agent })

const config: UserConfig = {
  ...base,
  server: { ...base.server, proxy: Object.fromEntries(Object.entries(base.server?.proxy ?? {}).map(([prefix, target]) => [prefix, kept(target)])) },
}

export default config
