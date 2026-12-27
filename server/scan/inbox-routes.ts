import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { INBOX_FOLDER_MAX, INBOX_ROWS, type InboxReady, type InboxView } from '../../shared/scan/inbox.ts'
import { OUTSIDE_MAX_BYTES } from '../../shared/scan/outside-text.ts'
import { readPlanBlock } from '../../shared/scan/plan-block.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { InboxFileNameSchema, type PlanInboxRow } from '../../shared/schemas/plan-inbox.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { dismissInboxRow, listInboxRowsOfDay } from '../repository/plan-inbox.ts'
import { fileDoorEnabledFor } from './enabled.ts'
import { folderNowOf, INBOX_FOLDER, readPlain } from './files.ts'
import { brokerNowFor } from './inbox-doors.ts'
import { isTooFull } from './inbox-files.ts'
import { textOf } from './inbox-judge.ts'

/**
 * **The plan folder's two routes** (SCAN-2, D-1270; the plan's §3B.4, §6).
 *
 * - `GET /api/scan/accounts/:id/inbox` — today's ready files and what became of the rest. It writes nothing. **A ready file is opened
 *   again and given only when it still holds the block its row names**: what he sees is what is on disk now.
 * - `POST /api/scan/accounts/:id/inbox/:file/dismiss` — «کنار گذاشتن»: its row alone, never the file. 409 when it is not ready.
 */
const EMPTY: InboxView = { on: false, clock: false, too_full: false, counts: { ready: 0, taken: 0, refused: 0 }, refused: null, ready: [], more: 0 }

export function inboxRoutes({ db, exportRoot, journalRoots, now, sim }: { db: Db; exportRoot: string; journalRoots: readonly string[]; now: () => Date; sim: boolean }) {
  const folderOf = (account: Account): string | null => {
    const folder = sim ? null : folderNowOf(exportRoot, journalRoots, INBOX_FOLDER)
    return folder !== null && fileDoorEnabledFor(db, account.id, folder) ? folder : null
  }
  return new Hono()
    .get('/accounts/:id/inbox', zValidator('param', z.strictObject({ id: IdSchema })), async (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const folder = folderOf(account)
      if (folder === null) return c.json(EMPTY)
      const tooFull = await isTooFull(folder).catch(() => false)
      const today = brokerNowFor(db, account, now())?.today
      if (today === undefined) return c.json({ ...EMPTY, on: true, too_full: tooFull })
      const rows = listInboxRowsOfDay(db, today).filter((row) => row.account_id === account.id || (row.account_id === null && row.state === 'REFUSED'))
      const of = (state: PlanInboxRow['state']): PlanInboxRow[] => rows.filter((row) => row.state === state).reverse() // newest name first
      const [ready, refused] = [of('READY'), of('REFUSED')]
      const given = await givenOf(folder, ready)
      const newest = refused.reduce<PlanInboxRow | null>((last, row) => (last === null || row.seen_at > last.seen_at ? row : last), null)
      const view: InboxView = {
        on: true, clock: true, too_full: tooFull, counts: { ready: ready.length, taken: of('TAKEN').length, refused: refused.length },
        refused: newest?.refusal == null ? null : { file_name: newest.file_name, refusal: newest.refusal },
        ...given,
      }
      return c.json(view)
    })
    .post('/accounts/:id/inbox/:file/dismiss', zValidator('param', z.strictObject({ id: IdSchema, file: InboxFileNameSchema })), (c) => {
      const { id, file } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      if (folderOf(account) === null || !dismissInboxRow(db, { file, accountId: account.id })) return c.json({ refused: 'NOT_READY' } as const, 409)
      return c.json({ dismissed: file } as const)
    })
}

/** The newest three that can be given: one whose file is gone or changed is passed over, and hides no other. The rest are counted, unopened. */
async function givenOf(folder: string, rows: readonly PlanInboxRow[]): Promise<Pick<InboxView, 'ready' | 'more'>> {
  const ready: InboxReady[] = []
  for (const [index, row] of rows.slice(0, INBOX_FOLDER_MAX).entries()) {
    if (ready.length === INBOX_ROWS) return { ready, more: rows.length - index }
    const one = await readyOf(folder, row)
    if (one !== null) ready.push(one)
  }
  return { ready, more: 0 }
}

/** The file as it is now, when it still holds its row's block; null otherwise. */
async function readyOf(folder: string, row: PlanInboxRow): Promise<InboxReady | null> {
  const opened = await readPlain(folder, row.file_name, OUTSIDE_MAX_BYTES).catch(() => null)
  const text = opened === null || opened.bytes.length > OUTSIDE_MAX_BYTES ? null : textOf(opened.bytes)
  if (text === null) return null
  const read = readPlanBlock(text)
  return read.read === 'WHOLE' && read.block.sha256 === row.block_sha256 ? { file_name: row.file_name, text, age_seconds: row.age_seconds, seen_at: row.seen_at } : null
}
