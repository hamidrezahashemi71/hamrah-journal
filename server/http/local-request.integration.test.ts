import fs from 'node:fs'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ANSWER_POLICY } from '../../shared/security/csp.ts'
import { listFilesRecursively, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **Every request is known to come from his own page** (SEC-1, D-1059) — the rule through the app, on the routes the
 * threat model named (H1): the card-image upload a cross-site `<form>` could send with no preflight, a `Host` a
 * rebinding page sends, the restore that needs no id at all. And his own page, untouched.
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
let idCounter: number

beforeEach(() => {
  temp = makeTempDb()
  idCounter = 0
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot,
    now: () => new Date('2026-11-21T10:00:00+03:30'),
    newId: () => `00000000-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`,
  })
})
afterEach(() => {
  temp.cleanup()
})

const HIS_HOST = '127.0.0.1:8787'
const HIS_PAGE = { host: HIS_HOST, 'sec-fetch-site': 'same-origin', origin: `http://${HIS_HOST}` }
const ANOTHER_SITE = { host: HIS_HOST, 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }
const REBOUND = { host: 'evil.example:8787', 'sec-fetch-site': 'same-origin', origin: 'http://evil.example:8787' }

const PNG = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))

/** A card, made as the e2e runner and his scripts make one: no `Sec-Fetch-Site`, no `Origin` (his ruling Q1). */
async function aCard(): Promise<string> {
  const json = { 'content-type': 'application/json' }
  const account = await app.request('/api/accounts', {
    method: 'POST', headers: json,
    body: JSON.stringify({ name: 'Prop', account_type: 'PROP', broker: 'FTMO', opened_on: '2026-11-01', initial_balance_minor: 1_000_000 }),
  })
  expect(account.status).toBe(201)
  const { id } = (await account.json()) as { id: string }
  const card = await app.request('/api/cards', { method: 'POST', headers: json, body: JSON.stringify({ account_id: id, kind: 'ANALYSIS', day: '2026-11-21' }) })
  expect(card.status).toBe(201)
  return ((await card.json()) as { id: string }).id
}

/** What a `<form enctype="multipart/form-data">` on any page can send: no preflight. */
function upload(cardId: string, headers: Record<string, string>): Promise<Response> {
  const form = new FormData()
  form.append('file', new File([PNG], 'shot.png', { type: 'image/png' }))
  form.append('width', '1')
  form.append('height', '1')
  return Promise.resolve(app.request(`/api/cards/${cardId}/images`, { method: 'POST', headers, body: form }))
}

const imageRows = (): number => (temp.db.prepare('SELECT COUNT(*) AS n FROM card_images').get() as { n: number }).n
const storedFiles = (): string[] => (fs.existsSync(temp.mediaRoot) ? listFilesRecursively(temp.mediaRoot) : [])

describe('a page of another site', () => {
  it('cannot upload to a card’s images — refused, and nothing is written', async () => {
    const cardId = await aCard()

    const refused = await upload(cardId, ANOTHER_SITE)
    expect(refused.status).toBe(403)
    expect(await refused.json()).toEqual({ error: 'only his journal’s own page may ask this' })
    // A browser without Sec-Fetch-Site still names where the form came from.
    expect((await upload(cardId, { host: HIS_HOST, origin: 'https://evil.example' })).status).toBe(403)
    // Nor this machine on another port: another origin.
    expect((await upload(cardId, { host: HIS_HOST, 'sec-fetch-site': 'same-site', origin: 'http://127.0.0.1:5173' })).status).toBe(403)

    expect(imageRows()).toBe(0)
    expect(storedFiles()).toEqual([])
  })

  it('cannot restore a backup over his journal, nor take one, nor read a list', async () => {
    expect((await app.request('/api/backups/restore', { method: 'POST', headers: ANOTHER_SITE })).status).toBe(403)
    expect((await app.request('/api/backups', { method: 'POST', headers: ANOTHER_SITE })).status).toBe(403)
    expect((await app.request('/api/accounts', { headers: ANOTHER_SITE })).status).toBe(403)
    expect(fs.existsSync(temp.backupsRoot) ? fs.readdirSync(temp.backupsRoot) : []).toEqual([]) // no backup taken
  })

  it('can still open a stored screenshot by its address — a link, not a request of the app', async () => {
    expect((await app.request('/media/nothing-here.png', { headers: ANOTHER_SITE })).status).toBe(404)
  })
})

describe('a page that rebinds its own name to this machine', () => {
  it('is refused — reads as well as writes', async () => {
    const cardId = await aCard()
    for (const response of [
      await upload(cardId, REBOUND),
      await app.request('/api/accounts', { headers: REBOUND }),
      await app.request('/api/health', { headers: REBOUND }),
      await app.request('/media/x.png', { headers: REBOUND }),
      await app.request('http://evil.example:8787/api/accounts'), // made in-process: the URL's own host is read
    ]) {
      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({ error: 'this journal answers only to this machine’s own name' })
    }
    expect(imageRows()).toBe(0)
  })
})

describe('his own page', () => {
  it('is untouched: the same upload is stored', async () => {
    const cardId = await aCard()
    expect((await upload(cardId, HIS_PAGE)).status).toBe(201)
    // A browser without Sec-Fetch-Site: its Origin is this very origin.
    expect((await upload(cardId, { host: HIS_HOST, origin: `http://${HIS_HOST}` })).status).toBe(201)
    // Behind Vite's proxy (`changeOrigin`): the API's Host, the page's Origin — the browser's word decides.
    expect((await upload(cardId, { host: '127.0.0.1:8799', 'sec-fetch-site': 'same-origin', origin: 'http://127.0.0.1:5173' })).status).toBe(201)
    // Under any of this machine's names.
    expect((await upload(cardId, { ...HIS_PAGE, host: 'localhost:8787', origin: 'http://localhost:8787' })).status).toBe(201)
    expect(imageRows()).toBe(4)
    expect((await app.request('/api/accounts', { headers: HIS_PAGE })).status).toBe(200)
  })

  it('and a program of his, with neither header, as before (his ruling Q1)', async () => {
    const cardId = await aCard()
    expect((await upload(cardId, {})).status).toBe(201)
    expect((await upload(cardId, { host: HIS_HOST })).status).toBe(201)
  })
})

describe('every answer', () => {
  it('is never sniffed and never a page — a refusal included', async () => {
    for (const response of [await app.request('/api/accounts'), await app.request('/api/accounts', { headers: ANOTHER_SITE })]) {
      expect(response.headers.get('x-content-type-options')).toBe('nosniff')
      expect(response.headers.get('content-security-policy')).toBe(ANSWER_POLICY)
    }
  })
})
