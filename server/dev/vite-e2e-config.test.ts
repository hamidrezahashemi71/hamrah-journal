import { readFileSync } from 'node:fs'
import { createServer as createApi, get, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createServer, type ProxyOptions } from 'vite'

import base from '../../vite.config.ts'
import config from './vite.e2e.config.ts'

/**
 * **A test run's `/api` answers leave the browser its connection** (D-1231) — asked of a real Vite in front of a stand-in API.
 *
 * Red-proofs, this file alone: the proxy without its agent; a prefix of the app's own proxy left out; `dev:test` on the
 * app's config.
 */
const REPO = join(import.meta.dirname, '../..')
const closers: (() => Promise<unknown>)[] = []
afterEach(async () => { for (const close of closers.splice(0)) await close() })

describe('the page’s server in a test run', () => {
  it('proxies exactly what the app’s own does, to the same place', () => {
    const targets = Object.entries(config.server?.proxy ?? {}).map(([prefix, one]) => [prefix, (one as ProxyOptions).target])
    expect(Object.fromEntries(targets)).toEqual(base.server?.proxy)
  })

  it('is the one the run starts, and nothing else is', () => {
    const { scripts } = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
    expect(Object.entries(scripts).filter(([, line]) => line.includes('vite.e2e.config.ts')).map(([name]) => name)).toEqual(['dev:test'])
  })

  it('does not tell the browser to close after an answer', async () => {
    const api = createApi((_request, response) => { response.end('{}') })
    await new Promise<void>((done) => { api.listen(0, '127.0.0.1', done) })
    closers.push(() => new Promise((done) => { api.closeAllConnections(); api.close(done) }))
    const proxy = config.server?.proxy?.['/api'] as ProxyOptions
    const vite = await createServer({ configFile: false, root: join(REPO, 'server/dev/fixtures'), logLevel: 'silent', optimizeDeps: { noDiscovery: true }, server: { host: '127.0.0.1', port: 0, ws: false, watch: null, proxy: { '/api': { ...proxy, target: `http://127.0.0.1:${String((api.address() as AddressInfo).port)}` } } } })
    closers.push(() => vite.close())
    await vite.listen()
    const { port } = vite.httpServer?.address() as AddressInfo
    const answer = await new Promise<IncomingMessage>((done, fail) => { get({ host: '127.0.0.1', port, path: '/api/x' }, done).on('error', fail) })
    answer.resume()
    expect(answer.statusCode).toBe(200)
    expect(answer.headers.connection).not.toBe('close')
  }, 60_000)
})
