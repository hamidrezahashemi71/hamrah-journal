import { readFileSync } from 'node:fs'
import { Agent, createServer as createApi, get, type IncomingMessage, type RequestListener } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { afterEach, describe, expect, it } from 'vitest'
import { createServer, type Plugin, type ProxyOptions } from 'vite'

import base from '../../vite.config.ts'
import config from './vite.e2e.config.ts'

/**
 * **A test run's `/api` answers leave the browser its connection** (D-1231) — asked of a real Vite in front of a stand-in API.
 *
 * Red-proofs, this file alone: the proxy without its agent; the agent without its `timeout`; an answer cut at 2 s
 * (`proxyTimeout`); the page's server without `holdsConnections`; a prefix of the app's own proxy left out; `dev:test` on the
 * app's config.
 */
const REPO = join(import.meta.dirname, '../..')
const closers: (() => Promise<unknown>)[] = []
afterEach(async () => { for (const close of closers.splice(0)) await close() })

/** What the run's config adds to the app's own plugins. */
function ownPlugin(): Plugin {
  const added = (config.plugins ?? []).filter((one) => !(base.plugins ?? []).includes(one))
  if (added.length !== 1) throw new Error('the run adds one plugin of its own')
  return added[0] as Plugin
}

describe('the page’s server in a test run', () => {
  it('proxies exactly what the app’s own does, to the same place', () => {
    const targets = Object.entries(config.server?.proxy ?? {}).map(([prefix, one]) => [prefix, (one as ProxyOptions).target])
    expect(Object.fromEntries(targets)).toEqual(base.server?.proxy)
  })

  it('is the one the run starts, and nothing else is', () => {
    const { scripts } = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
    expect(Object.entries(scripts).filter(([, line]) => line.includes('vite.e2e.config.ts')).map(([name]) => name)).toEqual(['dev:test'])
  })

  /** A real Vite with the run's own proxy, in front of a stand-in API; `opened` counts the connections the API was given. */
  async function served(answer: RequestListener): Promise<{ ask: (agent?: Agent) => Promise<IncomingMessage>; opened: () => number; idleMs: number }> {
    const api = createApi(answer)
    let opened = 0
    api.on('connection', () => { opened += 1 })
    await new Promise<void>((done) => { api.listen(0, '127.0.0.1', done) })
    closers.push(() => new Promise((done) => { api.closeAllConnections(); api.close(done) }))
    const proxy = config.server?.proxy?.['/api'] as ProxyOptions
    const vite = await createServer({ configFile: false, root: join(REPO, 'server/dev/fixtures'), logLevel: 'silent', plugins: [ownPlugin()], optimizeDeps: { noDiscovery: true }, server: { host: '127.0.0.1', port: 0, ws: false, watch: null, proxy: { '/api': { ...proxy, target: `http://127.0.0.1:${String((api.address() as AddressInfo).port)}` } } } })
    closers.push(() => vite.close())
    await vite.listen()
    const { port } = vite.httpServer?.address() as AddressInfo
    const ask = async (agent?: Agent): Promise<IncomingMessage> => {
      const answer = await new Promise<IncomingMessage>((done, fail) => { get({ host: '127.0.0.1', port, path: '/api/x', agent }, done).on('error', fail) })
      answer.resume()
      return answer
    }
    return { ask, opened: () => opened, idleMs: api.keepAliveTimeout }
  }

  it('does not tell the browser to close after an answer', async () => {
    const { ask } = await served((_request, response) => { response.end('{}') })
    const answer = await ask()
    expect(answer.statusCode).toBe(200)
    expect(answer.headers.connection).not.toBe('close')
  }, 60_000)

  it('keeps a connection between two requests, and lets an idle one go before the API would close it', async () => {
    const { ask, opened, idleMs } = await served((_request, response) => { response.end('{}') })
    await ask()
    await setTimeout(200)
    await ask()
    expect(opened()).toBe(1)
    // Idle for just under the API's own limit: the API still holds the connection, so only the proxy can have let it go.
    await setTimeout(idleMs - 500)
    expect((await ask()).statusCode).toBe(200)
    expect(opened()).toBe(2)
  }, 60_000)

  // Playwright's own agent, as it is made: it keeps connections and has no limit of its own, so the page's server must not close one.
  it('never closes a connection the test runner keeps', async () => {
    const { ask, idleMs } = await served((_request, response) => { response.end('{}') })
    const runner = new Agent({ keepAlive: true, maxSockets: 1 })
    closers.push(() => { runner.destroy(); return Promise.resolve() })
    const first = (await ask(runner)).socket.localPort
    // Past the 5 s Node would close at, and the second it adds.
    await setTimeout(idleMs + 1_500)
    const second = await ask(runner)
    expect(second.statusCode).toBe(200)
    expect(second.socket.localPort).toBe(first)
  }, 60_000)

  it('does not cut an answer that takes longer than the idle limit', async () => {
    const { ask } = await served((_request, response) => { void setTimeout(5_000).then(() => response.end('{}')) })
    expect((await ask()).statusCode).toBe(200)
  }, 60_000)
})
