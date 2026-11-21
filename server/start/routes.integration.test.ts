import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createApp } from '../http/app.ts'
import { localRequestGuard } from '../http/local-request.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { composeJournal, type JournalDeps } from './journal.ts'

/**
 * **Every route a start registers, in the order it registers them — the same before VERIFY-3b and after** (D-958).
 *
 * The frozen list was read from a running `node server/main.ts` at HEAD 7241c89, before the composition left `main.ts`
 * (a preload recorded the app every `route()` was called on). Hono answers a request by its handlers in registration
 * order, so the order is part of "the same responses": a middleware moved, a route dropped or a mount reordered fails
 * here. The simulator's list (309, with its clock preload — not composable in-process) was compared the same way, once.
 *
 * Composed with a `startLoop` that arms nothing, so no timer runs in this process (`loop.ts`).
 */
const FROZEN = JSON.parse(fs.readFileSync(new URL('./routes.frozen.json', import.meta.url), 'utf8')) as { work: string[]; client: string[] }

let temp: TempDb

beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

function depsOf(clientRoot: string | null): JournalDeps {
  const root = temp.dataRoot
  return {
    db: temp.db, instance: 'WORK', identity: { root: null, commit: null, build: null }, connectorUrl: 'http://127.0.0.1:9', clientRoot, clientUrl: 'http://127.0.0.1:5173',
    // Every folder a pass or a reader could reach is this test's own — never his MetaTrader folders (`notifyFolder` reads APPDATA).
    env: { HAMRAH_DATA_ROOT: root, HAMRAH_LIVE_GUARD: 'off', APPDATA: path.join(root, 'appdata'), HAMRAH_EXEC_FOLDER: path.join(root, 'exec'), HAMRAH_PREP_FOLDER: path.join(root, 'prep'), HAMRAH_SIM_ROOT: path.join(root, 'sim') },
    paths: { dataRoot: root, mediaRoot: temp.mediaRoot, backupsRoot: temp.backupsRoot, secretsRoot: path.join(root, 'secrets'), exportRoot: path.join(root, 'exports'), dbFile: temp.dbFile },
    startLoop: () => undefined,
  }
}

const inventory = (routes: readonly { method: string; path: string }[]): string[] => routes.map((route) => `${route.method} ${route.path}`)

function builtClient(): string {
  const client = path.join(temp.dataRoot, 'client')
  fs.mkdirSync(client, { recursive: true })
  fs.writeFileSync(path.join(client, 'index.html'), '<!doctype html>')
  return client
}

describe('the routes a start registers', () => {
  it('his journal: the same routes, in the same order, as before VERIFY-3b', async () => {
    const { app } = await composeJournal(depsOf(null))
    expect(inventory(app.routes)).toEqual(FROZEN.work)
  })

  it('his journal with its built client: the same, the page served last', async () => {
    const { app } = await composeJournal(depsOf(builtClient()))
    expect(inventory(app.routes)).toEqual(FROZEN.client)
  })
})

/**
 * **No route outside the request rule** (SEC-1, D-1059; modules spec C16). Hono answers by its handlers in registration
 * order, so the rule registered first stands in front of every route. Its second half (his page only) reaches every
 * method but GET/HEAD and every `/api` path; what is left is a GET outside `/api`, which must be one of these reads —
 * the page's files and a stored screenshot — or the middlewares that answer nothing of their own. A new route that
 * could change something there fails here by name: put it under `/api`, or say here why it changes nothing.
 */
const READS_OUTSIDE_API = new Set([
  'ALL /*', // the rule itself, the daily backup (acts on a write only), the built client's files
  'GET /media/*', // a stored screenshot
])
const READ_METHODS = new Set(['GET', 'HEAD', 'ALL']) // `ALL` answers a GET too

const outsideTheRule = (routes: readonly { method: string; path: string }[]): string[] =>
  inventory(routes.filter((route) => READ_METHODS.has(route.method) && route.path !== '/api' && !route.path.startsWith('/api/')))
    .filter((route) => !READS_OUTSIDE_API.has(route))

describe('every route behind the request rule (C16)', () => {
  it.each([['his journal', false], ['his journal with its built client', true]])('%s: the rule first, once, and nothing outside it', async (_, client) => {
    const { app } = await composeJournal(depsOf(client ? builtClient() : null))
    expect(app.routes[0]).toMatchObject({ method: 'ALL', path: '/*' })
    expect(app.routes[0]?.handler).toBe(localRequestGuard)
    expect(app.routes.filter((route) => route.handler === localRequestGuard)).toHaveLength(1)
    expect(outsideTheRule(app.routes)).toEqual([])
  })

  it('the simulator’s journal: the same app, the same rule first (its own routes are under /api, its page a read)', () => {
    const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, instance: 'SIM' })
    expect(app.routes[0]?.handler).toBe(localRequestGuard)
  })
})
