import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { SCAN_CONSENT_VERSION } from '../../shared/scan/consent.ts'
import { ScanPressSchema, type ScanSwitchView } from '../../shared/scan/switch.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import { ScanAccountSchema } from '../../shared/schemas/scan-account.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { getScanAccount, setScanSwitch } from '../repository/scan-accounts.ts'
import { scanEnabledFor, writableAccount } from './enabled.ts'
import { judgeFolder, ScanFolderRefused, scanFolderOf } from './files.ts'

/**
 * **The switch of «تصویر بازار», read and pressed** (SCAN-1 commit 4, D-1194; the plan's §10 with the reviewer's MINOR 3)
 * — a journal read and a journal write; nothing here reaches MetaTrader or the folder's files.
 *
 * - `GET /api/scan/accounts/:id` — the switch, its consent, the line's current version and the folder a snapshot would be
 *   written to NOW (null when it is refused, or is not a folder the row can hold).
 * - `PUT /api/scan/accounts/:id` — **ON** carries the version of the line he was shown and the folder it named: 409
 *   `CONSENT_VERSION` for another version, `NO_FOLDER` when no folder may be written to (refused, or failing the row's own
 *   rule — never a 500 from its CHECK), `FOLDER` when the folder now is not the one shown; else the whole row, the press's
 *   own moment in UTC. **OFF** is never refused: `writes = 0` alone, nothing with no row, the consent kept (rule 3).
 */
export const SCAN_PATH = '/api/scan'

const AccountParam = z.strictObject({ id: IdSchema })
const RowFolder = ScanAccountSchema.shape.consented_folder

export function scanRoutes({ db, exportRoot, journalRoots, now, sim }: { db: Db; exportRoot: string; journalRoots: readonly string[]; now: () => Date; sim: boolean }) {
  /** The folder as it is now — null when a snapshot may not be written there, or the row could not hold its name. */
  const folderNow = (): string | null => {
    if (!RowFolder.safeParse(scanFolderOf(exportRoot)).success) return null // a name the row cannot hold is not looked for on disk
    try {
      return judgeFolder(exportRoot, journalRoots)
    } catch (cause: unknown) {
      if (cause instanceof ScanFolderRefused) return null
      throw cause
    }
  }
  /** Written now: the switch's rule, and an account the writer writes for — live, bound to a login, never the simulator's. */
  const writtenFor = (account: Account, folder: string | null): boolean => {
    const login = account.mt5_account_number
    return !sim && login !== null && writableAccount(db, account.id, login) !== null && scanEnabledFor(db, account.id, folder)
  }
  const viewOf = (account: Account): ScanSwitchView => {
    const row = getScanAccount(db, account.id)
    const folder = folderNow()
    return {
      enabled: writtenFor(account, folder), writes: row?.writes === 1, consent_version: row?.consent_version ?? null,
      consented_at: row?.consented_at ?? null, consented_folder: row?.consented_folder ?? null, current_version: SCAN_CONSENT_VERSION, folder,
    }
  }

  return new Hono()
    .get('/accounts/:id', zValidator('param', AccountParam), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(viewOf(account))
    })
    .put('/accounts/:id', zValidator('param', AccountParam), zValidator('json', ScanPressSchema), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const press = c.req.valid('json')
      if (!press.writes) {
        setScanSwitch(db, account.id, { on: false })
        return c.json(viewOf(account))
      }
      if (press.consent_version !== SCAN_CONSENT_VERSION) return c.json({ refused: 'CONSENT_VERSION' } as const, 409)
      const folder = folderNow()
      if (folder === null) return c.json({ refused: 'NO_FOLDER' } as const, 409)
      if (press.folder !== folder) return c.json({ refused: 'FOLDER', folder } as const, 409)
      setScanSwitch(db, account.id, { on: true, consent: { consent_version: press.consent_version, consented_at: now().toISOString(), consented_folder: folder } })
      return c.json(viewOf(account))
    })
}
