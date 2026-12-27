import fs from 'node:fs'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { FILE_CONSENT_VERSION, PASTE_CONSENT_VERSION } from '../../shared/scan/door-consent.ts'
import type { PlanDoorsView } from '../../shared/scan/doors.ts'
import { setAccountArchived } from '../repository/accounts.ts'
import { getPlanDoors, setDoorSwitch } from '../repository/plan-door-accounts.ts'
import { LOGIN, makeExportRoot, seedScanAccount } from '../test-support/scan-look.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { planDoorRoutes } from './door-routes.ts'

/**
 * **«پلن از چت»'s two routes** (SCAN-2, D-1263): a press is one door's; ON carries the version of its own line and, for the
 * folder's, the folder the GET showed — 409 with its code and nothing written, the folder not even made, when either is not
 * what the server holds; OFF is never refused and keeps the consent. In the simulator's journal neither door is open.
 *
 * Red-proofs, this file alone: ON taking any version; the folder's door open for a folder that moved; the simulator's open.
 */
let temp: TempDb
let exportRoot: ReturnType<typeof makeExportRoot>
let inbox: string
const PRESS = '2026-12-27T09:15:00.000Z'

beforeEach(() => {
  temp = makeTempDb()
  exportRoot = makeExportRoot()
  inbox = path.join(exportRoot.root, 'plan-inbox')
})
afterEach(() => {
  temp.cleanup()
  exportRoot.cleanup()
})

interface Where { readonly root?: string; readonly sim?: boolean }
const app = ({ root = exportRoot.root, sim = false }: Where = {}) =>
  new Hono().route('/api/scan', planDoorRoutes({ db: temp.db, exportRoot: root, journalRoots: [temp.dataRoot], now: () => new Date(PRESS), sim }))
const get = async (id: string, where?: Where): Promise<PlanDoorsView> => (await (await app(where).request(`/api/scan/accounts/${id}/doors`)).json()) as PlanDoorsView
const put = (id: string, body: unknown, where?: Where) =>
  app(where).request(`/api/scan/accounts/${id}/doors`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const PASTE_ON = { door: 'pastes', on: true, consent_version: PASTE_CONSENT_VERSION }
const filesOn = (folder = inbox) => ({ door: 'files', on: true, consent_version: FILE_CONSENT_VERSION, folder })

describe('GET /api/scan/accounts/:id/doors', () => {
  it('says both off with no consent, and the folder it would name — reading makes nothing', async () => {
    const { id } = seedScanAccount(temp.db)
    expect(await get(id)).toEqual({ pastes: false, files: false, paste_consent_version: null, file_consent_version: null, enabled: { pastes: false, files: false }, login: String(LOGIN), folder: inbox })
    expect(getPlanDoors(temp.db, id)).toBeNull()
    expect(fs.existsSync(inbox)).toBe(false)
    expect((await app().request(`/api/scan/accounts/${crypto.randomUUID()}/doors`)).status).toBe(404)
    expect((await app().request('/api/scan/accounts/not-an-id/doors')).status).toBe(400)
  })

  it('says a door open only under its current line, for the folder as it is now, on a live account of his own journal', async () => {
    const { id } = seedScanAccount(temp.db)
    setDoorSwitch(temp.db, id, { door: 'pastes', on: true, consent: { version: PASTE_CONSENT_VERSION, at: PRESS } })
    setDoorSwitch(temp.db, id, { door: 'files', on: true, consent: { version: FILE_CONSENT_VERSION, at: PRESS, folder: inbox } })
    const enabled = async (where?: Where) => (await get(id, where)).enabled
    expect(await enabled()).toEqual({ pastes: true, files: true })
    expect(await enabled({ sim: true })).toEqual({ pastes: false, files: false })
    const moved = makeExportRoot()
    try {
      expect(await enabled({ root: moved.root })).toEqual({ pastes: true, files: false })
    } finally {
      moved.cleanup()
    }
    setDoorSwitch(temp.db, id, { door: 'pastes', on: true, consent: { version: PASTE_CONSENT_VERSION + 1, at: PRESS } })
    expect(await enabled()).toEqual({ pastes: false, files: true })
    setDoorSwitch(temp.db, id, { door: 'files', on: true, consent: { version: FILE_CONSENT_VERSION + 1, at: PRESS, folder: inbox } })
    expect(await enabled()).toEqual({ pastes: false, files: false })
    setDoorSwitch(temp.db, id, { door: 'pastes', on: true, consent: { version: PASTE_CONSENT_VERSION, at: PRESS } })
    setAccountArchived(temp.db, id, PRESS)
    expect(await get(id)).toMatchObject({ pastes: true, enabled: { pastes: false, files: false } })
  })
})

describe('PUT /api/scan/accounts/:id/doors', () => {
  it('opens each door on its own press, with that door’s consent and the press’s own moment — the folder made', async () => {
    const { id } = seedScanAccount(temp.db)
    const paste = await put(id, PASTE_ON)
    expect([paste.status, ((await paste.json()) as PlanDoorsView).enabled]).toEqual([200, { pastes: true, files: false }])
    expect(getPlanDoors(temp.db, id)).toMatchObject({ pastes: 1, files: 0, paste_consent_version: PASTE_CONSENT_VERSION, paste_consented_at: PRESS, file_consent_version: null, file_consented_folder: null })
    expect(fs.existsSync(inbox)).toBe(false)
    const files = await put(id, filesOn())
    expect([files.status, ((await files.json()) as PlanDoorsView).enabled]).toEqual([200, { pastes: true, files: true }])
    expect(getPlanDoors(temp.db, id)).toMatchObject({ pastes: 1, files: 1, file_consent_version: FILE_CONSENT_VERSION, file_consented_at: PRESS, file_consented_folder: inbox })
    expect(fs.statSync(inbox).isDirectory()).toBe(true)
  })

  it('refuses ON for another version of its line, or another folder than the one shown — nothing written, nothing made', async () => {
    const { id } = seedScanAccount(temp.db)
    for (const body of [{ ...PASTE_ON, consent_version: PASTE_CONSENT_VERSION + 1 }, { ...filesOn(), consent_version: FILE_CONSENT_VERSION + 1 }]) {
      const answer = await put(id, body)
      expect([answer.status, await answer.json()]).toEqual([409, { refused: 'CONSENT_VERSION' }])
    }
    const moved = await put(id, filesOn(path.join(exportRoot.root, 'old', 'plan-inbox')))
    expect([moved.status, await moved.json()]).toEqual([409, { refused: 'FOLDER', folder: inbox }])
    expect(getPlanDoors(temp.db, id)).toBeNull()
    expect(fs.existsSync(inbox)).toBe(false)
  })

  it.each([
    ['inside the journal’s data folder', () => path.join(temp.dataRoot, 'exports')],
    ['too long for the row', () => path.join(exportRoot.root, 'x'.repeat(1030))],
    ['with a control character the row refuses', () => path.join(exportRoot.root, 'a\u0001b')],
  ])('refuses the folder’s door with NO_FOLDER — never a 500 — for an export folder %s, and leaves the paste free', async (_label, root) => {
    const { id } = seedScanAccount(temp.db)
    const answer = await put(id, filesOn(path.join(root(), 'plan-inbox')), { root: root() })
    expect([answer.status, await answer.json()]).toEqual([409, { refused: 'NO_FOLDER' }])
    expect(getPlanDoors(temp.db, id)).toBeNull()
    expect((await put(id, PASTE_ON, { root: root() })).status).toBe(200)
  })

  it('refuses it when the name is taken by a file', async () => {
    const { id } = seedScanAccount(temp.db)
    fs.writeFileSync(inbox, 'x')
    const answer = await put(id, filesOn())
    expect([answer.status, await answer.json()]).toEqual([409, { refused: 'NO_FOLDER' }])
    expect(fs.readFileSync(inbox, 'utf8')).toBe('x')
  })

  it('closes a door whatever its version, its consent kept and the other door as it was — and with no row writes nothing', async () => {
    const { id } = seedScanAccount(temp.db)
    expect((await put(id, { door: 'files', on: false })).status).toBe(200)
    expect(getPlanDoors(temp.db, id)).toBeNull()
    await put(id, PASTE_ON)
    await put(id, filesOn())
    const on = getPlanDoors(temp.db, id)
    expect(((await (await put(id, { door: 'pastes', on: false })).json()) as PlanDoorsView).enabled).toEqual({ pastes: false, files: true })
    expect(getPlanDoors(temp.db, id)).toEqual({ ...on, pastes: 0 })
    expect(fs.existsSync(inbox)).toBe(true)
  })

  it('in the simulator’s journal: opens nothing and makes no folder', async () => {
    const { id } = seedScanAccount(temp.db)
    for (const body of [PASTE_ON, filesOn()]) expect(((await (await put(id, body, { sim: true })).json()) as PlanDoorsView).enabled).toEqual({ pastes: false, files: false })
    expect(fs.existsSync(inbox)).toBe(false)
  })

  it('takes nothing but its three bodies, and 404s an unknown account', async () => {
    const { id } = seedScanAccount(temp.db)
    const bad = [{ ...PASTE_ON, folder: inbox }, { door: 'files', on: true, consent_version: 1 }, { door: 'pastes', on: false, consent_version: 1 }, { door: 'both', on: false }, { ...PASTE_ON, on: 'yes' }]
    for (const body of bad) expect((await put(id, body)).status, JSON.stringify(body)).toBe(400)
    expect((await put(crypto.randomUUID(), PASTE_ON)).status).toBe(404)
  })
})
