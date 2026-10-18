import fs from 'node:fs'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { OpenFolderAnswer } from '../../shared/schemas/day-review.ts'
import { folderOpenerFor } from '../export/open-folder.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { makeAccount, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { mountDayReview } from './day-review-routes.ts'

/**
 * **«باز کردن پوشه»** (WRAP-1 item 2, D-544): the folder an export wrote, opened in Explorer — through the real routes,
 * with an opener that records the path instead of starting `explorer.exe`. The path is the server's own: worked out from
 * the export root and the account's folder, inside the root, and only a folder that exists.
 */
const DAY = '2026-10-12'
const RANGE_END = '2026-10-13'

let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

function journal(exportRoot: string | null = path.join(temp.dataRoot, 'exports')) {
  const account = createAccount(temp.db, makeAccount({ name: 'FeneFX-96938', mt5_account_number: 96_938, opened_on: '2026-10-01' }))
  createCard(temp.db, makeTradeCard(account.id, { day: DAY, occurred_at: `${DAY}T10:05:00+03:30` }), { by: 'owner' })
  const opened: string[] = []
  let ids = 0
  const app = new Hono()
  mountDayReview(app, {
    // Neither route reads MetaTrader: a connector nobody answers proves it.
    source: connectorAt('http://127.0.0.1:9'), db: temp.db, now: () => new Date('2026-10-14T06:00:00Z'), commit: null,
    mediaRoot: temp.mediaRoot, exportRoot, openFolder: (folder) => { opened.push(folder) },
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
  })
  const post = async (at: string, body: unknown) =>
    app.request(`/api/day-review/accounts/${account.id}${at}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return {
    opened,
    exportRange: async (from: string, to: string) => post('/export', { from, to }),
    open: async (day: string | null): Promise<OpenFolderAnswer> => (await (await post('/open-folder', { day })).json()) as OpenFolderAnswer,
    post,
  }
}

describe('«باز کردن پوشه»', () => {
  it('opens the day’s folder the export wrote — the path worked out on the server', async () => {
    const { exportRange, open, opened } = journal()
    await exportRange(DAY, DAY)

    expect(await open(DAY)).toEqual({ ok: true })
    expect(opened).toEqual([path.join(temp.dataRoot, 'exports', 'FeneFX-6938', DAY)])
  })

  it('opens the account’s folder for a range', async () => {
    const { exportRange, open, opened } = journal()
    await exportRange(DAY, RANGE_END)

    expect(await open(null)).toEqual({ ok: true })
    expect(opened).toEqual([path.join(temp.dataRoot, 'exports', 'FeneFX-6938')])
  })

  it('opens nothing for a day that was never exported, and says so', async () => {
    const { open, opened } = journal()
    expect(await open(DAY)).toEqual({ ok: false, error: 'nothing has been exported there yet' })
    expect(opened).toEqual([])
  })

  it('opens nothing where no export folder is configured', async () => {
    const { open, opened } = journal(null)
    expect(await open(DAY)).toEqual({ ok: false, error: 'no export folder is configured for this journal' })
    expect(opened).toEqual([])
  })

  /** The page names a day, never a path: anything else is refused at the schema, before a folder is worked out. */
  it.each([
    ['a path climbing out', { day: '..\\..\\Windows' }],
    ['a full path', { day: 'C:\\Windows' }],
    ['a folder beside the day', { day: DAY, folder: 'C:\\Windows' }],
  ])('refuses %s', async (_label, body) => {
    const { post, opened } = journal()
    expect((await post('/open-folder', body)).status).toBe(400)
    expect(opened).toEqual([])
  })
})

describe('which journal may open a window', () => {
  /** A test run or an e2e shard sets HAMRAH_DATA_ROOT, and must never start Explorer on his desk. */
  it('gives every journal with its own data root an opener that starts nothing', () => {
    const open = folderOpenerFor({ HAMRAH_DATA_ROOT: temp.dataRoot })
    expect(() => { open(temp.dataRoot) }).not.toThrow()
    expect(fs.existsSync(temp.dataRoot)).toBe(true)
  })
})
