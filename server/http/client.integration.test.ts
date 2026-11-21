import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ANSWER_POLICY, pagePolicy } from '../../shared/security/csp.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import { assertClientBuilt, ownedByApi, serveClient } from './client.ts'

/**
 * The built client, served beside the API (13c). A fake `dist/` in a temp folder, so this never depends
 * on whether `pnpm build` has been run, and the real routes underneath.
 */

let temp: TempDb
let clientRoot: string
let app: ReturnType<typeof createApp>

const INDEX = '<!doctype html><title>journal</title>'
const ASSET = 'console.log("built")'

beforeEach(() => {
  temp = makeTempDb()
  clientRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-client-'))
  fs.mkdirSync(path.join(clientRoot, 'assets'))
  fs.writeFileSync(path.join(clientRoot, 'index.html'), INDEX)
  fs.writeFileSync(path.join(clientRoot, 'assets', 'main-abc123.js'), ASSET)
  // A file where an API path would be: it must never answer in the API's place.
  fs.mkdirSync(path.join(clientRoot, 'api'))
  fs.writeFileSync(path.join(clientRoot, 'api', 'health'), 'impostor')

  app = serveClient(
    createApp({
      db: temp.db,
      mediaRoot: temp.mediaRoot,
      dataRoot: temp.dataRoot,
      backupsRoot: temp.backupsRoot,
    }),
    clientRoot,
  )
})

afterEach(() => {
  temp.cleanup()
  fs.rmSync(clientRoot, { recursive: true, force: true })
})

describe('the built client, served by the API process', () => {
  it('answers / with the built index.html, marked no-cache', async () => {
    const response = await app.request('/')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/^text\/html/)
    expect(response.headers.get('cache-control')).toBe('no-cache')
    expect(await response.text()).toBe(INDEX)
  })

  it('answers a built asset', async () => {
    const response = await app.request('/assets/main-abc123.js')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/javascript/)
    expect(await response.text()).toBe(ASSET)
  })

  it('serves the page and its files under the page’s policy, never sniffed (SEC-1, H5)', async () => {
    for (const file of ['/', '/assets/main-abc123.js']) {
      const response = await app.request(file)
      expect(response.headers.get('content-security-policy')).toBe(pagePolicy('WORK'))
      expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    }
    // The simulator's journal serves its files framed by his window (its page itself: `server/sim/routes.ts`).
    const sim = serveClient(createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, instance: 'SIM' }), clientRoot, 'SIM')
    expect((await sim.request('/')).headers.get('content-security-policy')).toBe(pagePolicy('SIM'))
    // An API answer beside them is never a page.
    expect((await app.request('/api/health')).headers.get('content-security-policy')).toBe(ANSWER_POLICY)
  })

  it('leaves /api to the API, even where the build folder holds a file at that path', async () => {
    const response = await app.request('/api/health')
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ data_root: temp.dataRoot })
  })

  it('does not serve an unknown path, or one that climbs out of the build folder', async () => {
    fs.writeFileSync(path.join(path.dirname(clientRoot), 'hamrah-outside.txt'), 'secret')
    try {
      expect((await app.request('/nothing-here.js')).status).toBe(404)
      expect((await app.request('/../hamrah-outside.txt')).status).toBe(404)
      expect((await app.request('/%2e%2e/hamrah-outside.txt')).status).toBe(404)
    } finally {
      fs.rmSync(path.join(path.dirname(clientRoot), 'hamrah-outside.txt'), { force: true })
    }
  })
})

describe('what belongs to the API', () => {
  it.each([
    ['/api', true],
    ['/api/accounts', true],
    ['/media/2026/09/x.png', true],
    ['/apiary.js', false],
    ['/mediaeval.png', false],
    ['/', false],
    ['/assets/api/x.js', false],
  ])('%s → %s', (requestPath, owned) => {
    expect(ownedByApi(requestPath)).toBe(owned)
  })
})

describe('a folder with no build in it', () => {
  it('is refused by name before the server starts', () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-empty-'))
    try {
      expect(() => { assertClientBuilt(empty) }).toThrow(/pnpm build/)
      expect(() => { assertClientBuilt(clientRoot) }).not.toThrow()
    } finally {
      fs.rmSync(empty, { recursive: true, force: true })
    }
  })
})
