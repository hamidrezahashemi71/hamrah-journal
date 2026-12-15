import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { SCAN_CONSENT_VERSION } from '../../shared/scan/consent.ts'
import { setAccountArchived } from '../repository/accounts.ts'
import { getScanAccount, setScanSwitch } from '../repository/scan-accounts.ts'
import { makeExportRoot, seedScanAccount, turnOn } from '../test-support/scan-look.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { scanRoutes } from './routes.ts'

/**
 * **The switch's two routes** (SCAN-1 commit 4, D-1194; the plan's §10 with the reviewer's MINOR 3): ON carries the line's
 * version and the folder the GET showed — 409 `CONSENT_VERSION`, `NO_FOLDER` (refused, or a folder the row cannot hold:
 * never a 500 from its CHECK), `FOLDER` (another folder now) — and writes the press's own moment; OFF is never refused,
 * writes `writes` alone, and nothing with no row.
 *
 * Red-proofed against this file alone: ON accepting a folder other than the one shown.
 */
let temp: TempDb
let exportRoot: ReturnType<typeof makeExportRoot>
const PRESS = '2026-12-15T09:15:00.000Z'

beforeEach(() => {
  temp = makeTempDb()
  exportRoot = makeExportRoot()
})
afterEach(() => {
  temp.cleanup()
  exportRoot.cleanup()
})

function app(root: string = exportRoot.root, sim = false) {
  return new Hono().route('/api/scan', scanRoutes({ db: temp.db, exportRoot: root, journalRoots: [temp.dataRoot], now: () => new Date(PRESS), sim }))
}
const put = (body: unknown, id: string, root?: string) =>
  app(root).request(`/api/scan/accounts/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

describe('GET /api/scan/accounts/:id', () => {
  it('says the switch, its consent, the line’s version and the folder now — 404 an unknown account', async () => {
    const account = seedScanAccount(temp.db)
    expect(await (await app().request(`/api/scan/accounts/${account.id}`)).json()).toEqual({
      enabled: false, writes: false, consent_version: null, consented_at: null, consented_folder: null, current_version: SCAN_CONSENT_VERSION, folder: exportRoot.folder,
    })
    expect((await app().request(`/api/scan/accounts/${crypto.randomUUID()}`)).status).toBe(404)
    expect((await app().request('/api/scan/accounts/not-an-id')).status).toBe(400)
  })

  it('says enabled only where a file is written: never an archived account, one bound to no login, or the simulator’s journal', async () => {
    const account = seedScanAccount(temp.db)
    turnOn(temp.db, account.id, exportRoot.folder)
    const enabled = async (sim = false): Promise<boolean> => ((await (await app(exportRoot.root, sim).request(`/api/scan/accounts/${account.id}`)).json()) as { enabled: boolean }).enabled
    expect(await enabled()).toBe(true)
    expect(await enabled(true)).toBe(false)
    setAccountArchived(temp.db, account.id, '2026-12-15T09:00:00.000Z')
    expect(await enabled()).toBe(false)
    const unbound = seedScanAccount(temp.db, { name: 'no login', mt5_account_number: null }, 1)
    turnOn(temp.db, unbound.id, exportRoot.folder)
    expect(((await (await app().request(`/api/scan/accounts/${unbound.id}`)).json()) as { enabled: boolean; writes: boolean })).toMatchObject({ enabled: false, writes: true })
  })

  it('shows no folder when a snapshot may not be written there', async () => {
    const account = seedScanAccount(temp.db)
    const view = await (await app(path.join(temp.dataRoot, 'exports')).request(`/api/scan/accounts/${account.id}`)).json() as { folder: string | null }
    expect(view.folder).toBeNull()
  })
})

describe('PUT /api/scan/accounts/:id', () => {
  it('turns it on with the version and the folder he was shown, the press’s own moment kept', async () => {
    const account = seedScanAccount(temp.db)
    const answer = await put({ writes: true, consent_version: SCAN_CONSENT_VERSION, folder: exportRoot.folder }, account.id)
    expect(answer.status).toBe(200)
    expect(await answer.json()).toMatchObject({ enabled: true, writes: true, consent_version: SCAN_CONSENT_VERSION, consented_at: PRESS, consented_folder: exportRoot.folder })
    expect(getScanAccount(temp.db, account.id)).toEqual({ account_id: account.id, writes: 1, consent_version: SCAN_CONSENT_VERSION, consented_at: PRESS, consented_folder: exportRoot.folder })
  })

  it('refuses ON for another version of the line, and for a folder other than the one shown — writing nothing', async () => {
    const account = seedScanAccount(temp.db)
    const version = await put({ writes: true, consent_version: SCAN_CONSENT_VERSION + 1, folder: exportRoot.folder }, account.id)
    expect([version.status, await version.json()]).toEqual([409, { refused: 'CONSENT_VERSION' }])
    const moved = await put({ writes: true, consent_version: SCAN_CONSENT_VERSION, folder: path.join(exportRoot.root, 'old', 'scan') }, account.id)
    expect([moved.status, await moved.json()]).toEqual([409, { refused: 'FOLDER', folder: exportRoot.folder }])
    expect(getScanAccount(temp.db, account.id)).toBeNull()
  })

  it.each([
    ['inside the journal’s data folder', () => path.join(temp.dataRoot, 'exports')],
    ['too long for the row', () => path.join(exportRoot.root, 'x'.repeat(1030))],
    ['with a control character the row refuses', () => path.join(exportRoot.root, 'a\u0001b')],
  ])('refuses ON with NO_FOLDER — never a 500 — for an export folder %s', async (_label, root) => {
    const account = seedScanAccount(temp.db)
    const folder = path.join(root(), 'scan')
    const answer = await put({ writes: true, consent_version: SCAN_CONSENT_VERSION, folder }, account.id, root())
    expect([answer.status, await answer.json()]).toEqual([409, { refused: 'NO_FOLDER' }])
    expect(getScanAccount(temp.db, account.id)).toBeNull()
  })

  it('turns it off whatever the version: writes alone, the consent kept — and with no row, writes nothing', async () => {
    const account = seedScanAccount(temp.db)
    const none = await put({ writes: false }, account.id)
    expect(none.status).toBe(200)
    expect(getScanAccount(temp.db, account.id)).toBeNull()
    turnOn(temp.db, account.id, exportRoot.folder)
    const consent = getScanAccount(temp.db, account.id)
    expect(await (await put({ writes: false }, account.id)).json()).toMatchObject({ enabled: false, writes: false })
    expect(getScanAccount(temp.db, account.id)).toEqual({ ...consent, writes: 0 })
    setScanSwitch(temp.db, account.id, { on: false })
  })

  it('takes nothing but its two bodies, and 404s an unknown account', async () => {
    const account = seedScanAccount(temp.db)
    for (const body of [{ writes: true, consent_version: 1 }, { writes: false, consent_version: 1 }, { writes: true, consent_version: 1, folder: exportRoot.folder, writes_too: 1 }, { writes: 'yes' }]) {
      expect((await put(body, account.id)).status, JSON.stringify(body)).toBe(400)
    }
    expect((await put({ writes: false }, crypto.randomUUID())).status).toBe(404)
  })
})
