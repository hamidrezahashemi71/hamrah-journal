import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import type { Page } from '@playwright/test'
import { Hono } from 'hono'

import { openDb } from '../server/db/connection.ts'
import { dataPathsOf } from '../server/db/paths.ts'
import { getInboxRow, listInboxRowsOfDay } from '../server/repository/plan-inbox.ts'
import { planDoorRoutes } from '../server/scan/door-routes.ts'
import { INBOX_FOLDER } from '../server/scan/files.ts'
import { inboxRoutes } from '../server/scan/inbox-routes.ts'
import { createInboxReader } from '../server/scan/inbox.ts'
import { leave, openFileDoor } from '../server/test-support/scan-inbox.ts'
import type { PlanInboxRow } from '../shared/schemas/plan-inbox.ts'

/**
 * **The plan folder, for a page whose server never reads one** (SCAN-2, D-1272). A browser run's server has no guard, so its scan
 * listener never looks, and its export root is not a test's to write in. Here the page's `/api/scan/**` calls are answered by the
 * SAME routes, run in this process over the shard's own journal, and `look` is one look of the real reader — over **a temp folder**,
 * never the server's, never his (rule 18). What a plan's save does is the shard server's own work.
 *
 * It keeps the clock `openExecutorDoor` put the page on (noon on the broker's, UTC+3): that door is opened first, for it also gives
 * the account its login and its measured clock.
 */
export interface PlanFolderDoor {
  /** A file left as a program leaves one, a minute old; its name — later than every one before it. A row is a name's, and the shard's tests share one journal. */
  leave(text: string): string
  /** One look of the reader, to its end. */
  look(): Promise<void>
  row(file: string): PlanInboxRow | null
  /** Every file of the folder with its bytes: the journal writes, moves and removes none. */
  files(): Record<string, string>
  close(): void
}

export async function openPlanFolderDoor(page: Page, { accountId, day, root }: { accountId: string; day: string; root: string }): Promise<PlanFolderDoor> {
  const db = openDb(dataPathsOf(root).dbFile)
  const exportRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-e2e-inbox-'))
  const folder = path.join(exportRoot, INBOX_FOLDER)
  fs.mkdirSync(folder)
  const now = new Date(`${day}T09:00:00Z`)
  const fail = (cause: unknown): never => { throw cause instanceof Error ? cause : new Error(String(cause)) }
  const deps = { db, exportRoot, journalRoots: [root], sim: false }
  openFileDoor(db, accountId, folder)
  const first = 100_000 + listInboxRowsOfDay(db, day).length
  let left = 0
  const reader = createInboxReader({ ...deps, language: () => 'en', report: fail, log: fail })
  const routed = { ...deps, now: () => now }
  const app = new Hono().route('/api/scan', planDoorRoutes(routed)).route('/api/scan', inboxRoutes(routed))
  await page.route('**/api/scan/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const body = request.postData()
    const response = await app.request(`${url.pathname}${url.search}`, { method: request.method(), headers: { 'content-type': 'application/json' }, ...(body === null ? {} : { body }) })
    await route.fulfill({ status: response.status, contentType: 'application/json', body: await response.text() })
  })
  return {
    leave: (text) => leave(folder, `plan-${day.replaceAll('-', '')}-${String(first + left++)}-XAUUSD.txt`, text, now.getTime()),
    async look() {
      reader.look(now)
      await reader.idle()
    },
    row: (file) => getInboxRow(db, file),
    files: () => Object.fromEntries(fs.readdirSync(folder).sort().map((name) => [name, fs.readFileSync(path.join(folder, name), 'utf8')])),
    close() {
      db.close()
      fs.rmSync(exportRoot, { recursive: true, force: true })
    },
  }
}
