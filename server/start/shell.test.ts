import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, describe, expect, it } from 'vitest'

import { healthRoutes, type HealthRouteDeps } from '../http/health.ts'
import type { ArmedJournal } from './journal.ts'
import { createShell } from './shell.ts'

/**
 * **What answers between listen and the journal's arrival** (VERIFY-3b, D-958): health and the page at once; anything
 * else held — never a 404, never partial — and handed to the journal untouched once it is ready.
 */
const HEALTH: HealthRouteDeps = { dataRoot: 'D:/data', mediaRoot: 'D:/data/media', backupsRoot: 'D:/data/backups', identity: { root: null, commit: null, build: null }, instance: 'WORK' }

/** A journal that says it is the journal — so an answer from it can never be mistaken for one from the shell. */
function journal(): ArmedJournal {
  const app = new Hono()
    .get('/api/accounts', (c) => c.json([{ id: 'a1', from: 'journal' }]))
    .get('/api/health', (c) => c.json({ from: 'journal' }))
    .post('/api/echo', async (c) => c.json({ from: 'journal', body: await c.req.json<unknown>() }, 201))
  app.notFound((c) => c.json({ error: 'not found', from: 'journal' }, 404))
  return { app, loop: { guard: true, passes: ['executor', 'guard'] } }
}

const request = (where: string, init?: RequestInit): Request => new Request(`http://127.0.0.1:8799${where}`, init)

/** Whether a promise has settled once everything already queued has run — a held request has not. */
async function settled(promise: Promise<unknown>): Promise<boolean> {
  let done = false
  void promise.then(() => { done = true }, () => { done = true })
  await new Promise((resolve) => { setImmediate(resolve) })
  return done
}

const answerOf = async (response: Response | Promise<Response>): Promise<{ status: number; body: string }> => {
  const settledResponse = await response
  return { status: settledResponse.status, body: await settledResponse.text() }
}

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true })
})

describe('the journal’s request rule, in front of the shell too (SEC-1, D-1059)', () => {
  it('refuses a rebound Host and another site’s page at once — nothing is held for the journal', async () => {
    const shell = createShell({ health: HEALTH, clientRoot: null })
    expect((await shell.fetch(new Request('http://evil.example:8799/api/health'))).status).toBe(403)
    expect((await shell.fetch(request('/api/health', { headers: { 'sec-fetch-site': 'cross-site' } }))).status).toBe(403)
    const refused = Promise.resolve(shell.fetch(request('/api/accounts', { method: 'POST', headers: { 'sec-fetch-site': 'cross-site' } })))
    expect(await settled(refused)).toBe(true)
    expect((await refused).status).toBe(403)
    expect((await shell.fetch(request('/api/health', { headers: { 'sec-fetch-site': 'same-origin' } }))).status).toBe(200)
  })
})

describe('before the journal is ready', () => {
  it('answers /api/health at once, exactly as the journal’s own health route does', async () => {
    const shell = createShell({ health: HEALTH, clientRoot: null })
    const expected = await answerOf(new Hono().route('/api/health', healthRoutes(HEALTH)).request('/api/health'))
    expect(await answerOf(shell.fetch(request('/api/health')))).toEqual(expected)
  })

  it('holds a feature request — no 404, no answer — and hands it to the journal once ready', async () => {
    const shell = createShell({ health: HEALTH, clientRoot: null })
    const held = Promise.resolve(shell.fetch(request('/api/accounts')))
    expect(await settled(held)).toBe(false)
    const armed = journal()
    shell.ready(armed)
    expect(await answerOf(held)).toEqual(await answerOf(armed.app.request('/api/accounts')))
  })

  it('holds a path nobody serves, and the 404 is the journal’s own', async () => {
    const shell = createShell({ health: HEALTH, clientRoot: null })
    const held = Promise.resolve(shell.fetch(request('/api/no-such-thing')))
    expect(await settled(held)).toBe(false)
    shell.ready(journal())
    expect(await answerOf(held)).toEqual({ status: 404, body: JSON.stringify({ error: 'not found', from: 'journal' }) })
  })

  it('hands a held write over with its body untouched', async () => {
    const shell = createShell({ health: HEALTH, clientRoot: null })
    const held = Promise.resolve(shell.fetch(request('/api/echo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"n":1}' })))
    expect(await settled(held)).toBe(false)
    shell.ready(journal())
    expect(await answerOf(held)).toEqual({ status: 201, body: JSON.stringify({ from: 'journal', body: { n: 1 } }) })
  })

  it('serves the built page at once, and still holds the API', async () => {
    const client = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-shell-'))
    roots.push(client)
    fs.writeFileSync(path.join(client, 'index.html'), '<!doctype html><title>hamrah</title>')
    const shell = createShell({ health: HEALTH, clientRoot: client })
    const page = await shell.fetch(request('/'))
    expect(page.status).toBe(200)
    expect(page.headers.get('cache-control')).toBe('no-cache')
    expect(await page.text()).toBe('<!doctype html><title>hamrah</title>')
    // The page's own `serveClient` passes an API path on; it is held, then the journal's answer comes through it whole.
    const held = Promise.resolve(shell.fetch(request('/api/accounts')))
    expect(await settled(held)).toBe(false)
    const armed = journal()
    shell.ready(armed)
    expect(await answerOf(held)).toEqual(await answerOf(armed.app.request('/api/accounts')))
  })
})

describe('once the journal is ready', () => {
  it('everything is the journal’s — health included', async () => {
    const shell = createShell({ health: HEALTH, clientRoot: null })
    shell.ready(journal())
    expect(await answerOf(shell.fetch(request('/api/health')))).toEqual({ status: 200, body: JSON.stringify({ from: 'journal' }) })
    expect(await answerOf(shell.fetch(request('/api/accounts')))).toEqual({ status: 200, body: JSON.stringify([{ id: 'a1', from: 'journal' }]) })
  })

  it('is handed one journal, once', () => {
    const shell = createShell({ health: HEALTH, clientRoot: null })
    shell.ready(journal())
    expect(() => { shell.ready(journal()) }).toThrow(/twice/)
  })
})
