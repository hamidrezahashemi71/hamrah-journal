import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { FILE_CONSENT_VERSION, PASTE_CONSENT_VERSION } from '../../shared/scan/door-consent.ts'
import { DoorPressSchema, type PlanDoorsView } from '../../shared/scan/doors.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { getPlanDoors, setDoorSwitch } from '../repository/plan-door-accounts.ts'
import { fileDoorEnabledFor, pasteEnabledFor } from './enabled.ts'
import { folderNowOf, INBOX_FOLDER, readyFolder, ScanFolderRefused } from './files.ts'

/**
 * **«پلن از چت»'s two switches, read and pressed** (SCAN-2, D-1263; the plan's §6) — `routes.ts`'s rules, one door a press.
 *
 * - `GET /api/scan/accounts/:id/doors` — each switch, its consent's version, whether the door is open now, and the folder.
 * - `PUT /api/scan/accounts/:id/doors` — **ON** carries the version of the line he was shown, and the folder door's the folder
 *   it named: 409 `CONSENT_VERSION`, `NO_FOLDER`, `FOLDER`, with nothing written. The folder door's makes the folder when it
 *   is not there, after every containment check, so a program has where to write. **OFF** is never refused: its switch alone.
 *
 * In the simulator's journal neither door is ever open, and no folder is made. Nothing here reads a file or MetaTrader.
 */
const AccountParam = z.strictObject({ id: IdSchema })

export function planDoorRoutes({ db, exportRoot, journalRoots, now, sim }: { db: Db; exportRoot: string; journalRoots: readonly string[]; now: () => Date; sim: boolean }) {
  const folderNow = (): string | null => folderNowOf(exportRoot, journalRoots, INBOX_FOLDER)
  const viewOf = (account: Account): PlanDoorsView => {
    const row = getPlanDoors(db, account.id)
    const folder = folderNow()
    return {
      pastes: row?.pastes === 1, files: row?.files === 1,
      paste_consent_version: row?.paste_consent_version ?? null, file_consent_version: row?.file_consent_version ?? null,
      enabled: { pastes: !sim && pasteEnabledFor(db, account.id), files: !sim && fileDoorEnabledFor(db, account.id, folder) },
      login: account.mt5_account_number === null ? null : String(account.mt5_account_number),
      folder,
    }
  }
  /** The folder, made if it is not there — null when the disk refuses it. */
  const made = async (folder: string): Promise<string | null> => {
    if (sim) return folder
    try {
      return await readyFolder(exportRoot, journalRoots, INBOX_FOLDER)
    } catch (cause: unknown) {
      if (cause instanceof ScanFolderRefused || (cause as NodeJS.ErrnoException).code !== undefined) return null
      throw cause
    }
  }

  return new Hono()
    .get('/accounts/:id/doors', zValidator('param', AccountParam), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(viewOf(account))
    })
    .put('/accounts/:id/doors', zValidator('param', AccountParam), zValidator('json', DoorPressSchema), async (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const press = c.req.valid('json')
      if (!press.on) {
        setDoorSwitch(db, account.id, { door: press.door, on: false })
        return c.json(viewOf(account))
      }
      if (press.consent_version !== (press.door === 'pastes' ? PASTE_CONSENT_VERSION : FILE_CONSENT_VERSION)) return c.json({ refused: 'CONSENT_VERSION' } as const, 409)
      const at = now().toISOString()
      if (press.door === 'pastes') {
        setDoorSwitch(db, account.id, { door: 'pastes', on: true, consent: { version: press.consent_version, at } })
        return c.json(viewOf(account))
      }
      const folder = folderNow()
      if (folder === null) return c.json({ refused: 'NO_FOLDER' } as const, 409)
      if (press.folder !== folder) return c.json({ refused: 'FOLDER', folder } as const, 409)
      if ((await made(folder)) === null) return c.json({ refused: 'NO_FOLDER' } as const, 409)
      if (getAccount(db, account.id) === null) return c.json({ error: 'not found' } as const, 404) // deleted while the folder was made
      setDoorSwitch(db, account.id, { door: 'files', on: true, consent: { version: press.consent_version, at, folder } })
      return c.json(viewOf(account))
    })
}
