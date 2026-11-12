import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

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

describe('the routes a start registers', () => {
  it('his journal: the same routes, in the same order, as before VERIFY-3b', async () => {
    const { app } = await composeJournal(depsOf(null))
    expect(inventory(app.routes)).toEqual(FROZEN.work)
  })

  it('his journal with its built client: the same, the page served last', async () => {
    const client = path.join(temp.dataRoot, 'client')
    fs.mkdirSync(client, { recursive: true })
    fs.writeFileSync(path.join(client, 'index.html'), '<!doctype html>')
    const { app } = await composeJournal(depsOf(client))
    expect(inventory(app.routes)).toEqual(FROZEN.client)
  })
})
