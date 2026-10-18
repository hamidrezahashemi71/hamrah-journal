import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { nowIsoWithOffset } from '../../shared/time.ts'
import { takeBackup } from '../backup/export.ts'
import { restoreNewestBackup } from '../backup/restore.ts'
import { createApp } from '../http/app.ts'
import { makeAccount, makeCard, makeImage } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount, deleteAccount, getAccount, listAccounts, setAccountArchived, updateAccount } from './accounts.ts'
import { createCardImage, listAllCardImages } from './card-images.ts'
import { createCard, listAllCards } from './cards.ts'

/**
 * **Archiving an account** (UX-1 item 4, migration 0016, D-366). The owner's terms: it leaves the list and the
 * switcher, **keeps all its data and backups**, and can be put back. So every case here is about what does *not*
 * move — its cards, images and binding — and about the stamp surviving the round trips a column can silently miss
 * (`accounts.ts`' warning: a column left out of `COLUMNS` reads back as its default, and passes every null fixture).
 */

let temp: TempDb
let backupsRoot: string

const ARCHIVED_AT = '2026-10-09T01:20:00+03:30'
const LATER = '2026-10-10T09:00:00+03:30'

beforeEach(() => {
  temp = makeTempDb()
  backupsRoot = path.join(path.dirname(temp.dbFile), 'backups')
})

afterEach(() => {
  temp.cleanup()
})

describe('the stamp', () => {
  it('round-trips a value only the archive could have written, and clears on the way back', () => {
    const account = createAccount(temp.db, makeAccount())
    expect(account.archived_at).toBeNull()

    expect(setAccountArchived(temp.db, account.id, ARCHIVED_AT)?.archived_at).toBe(ARCHIVED_AT)
    expect(getAccount(temp.db, account.id)?.archived_at).toBe(ARCHIVED_AT)
    expect(listAccounts(temp.db)[0]?.archived_at).toBe(ARCHIVED_AT)

    expect(setAccountArchived(temp.db, account.id, null)?.archived_at).toBeNull()
    expect(getAccount(temp.db, account.id)?.archived_at).toBeNull()
  })

  it('keeps the first instant when archived twice, and leaves updated_at alone', () => {
    const account = createAccount(temp.db, makeAccount())
    setAccountArchived(temp.db, account.id, ARCHIVED_AT)
    setAccountArchived(temp.db, account.id, LATER)
    const stored = getAccount(temp.db, account.id)
    expect(stored?.archived_at).toBe(ARCHIVED_AT)
    expect(stored?.updated_at).toBe(account.updated_at)
  })

  it('survives an edit of the account, which cannot set it', () => {
    const account = createAccount(temp.db, makeAccount())
    setAccountArchived(temp.db, account.id, ARCHIVED_AT)
    updateAccount(temp.db, account.id, { name: 'Renamed' }, LATER)
    expect(getAccount(temp.db, account.id)).toMatchObject({ name: 'Renamed', archived_at: ARCHIVED_AT })
    expect(() => updateAccount(temp.db, account.id, { archived_at: null } as never, LATER)).toThrow()
  })

  it('is null for an account that does not exist', () => {
    expect(setAccountArchived(temp.db, '00000000-0000-4000-8000-999999999999', ARCHIVED_AT)).toBeNull()
  })

  it('is refused by the CHECK when it is not an instant with its offset', () => {
    const account = createAccount(temp.db, makeAccount())
    for (const value of ['5', '2026-10-09', '2026-10-09T01:20:00', 'yesterday']) {
      expect(() => temp.db.prepare('UPDATE accounts SET archived_at = ? WHERE id = ?').run(value, account.id), value).toThrow(/CHECK/)
    }
  })
})

describe('what stays', () => {
  it('moves no card, no image row and no binding', () => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: 53_080_421 }))
    const card = createCard(temp.db, makeCard(account.id), { by: 'owner' })
    createCardImage(temp.db, makeImage(card.id), { by: 'owner' })

    setAccountArchived(temp.db, account.id, ARCHIVED_AT)

    expect(listAllCards(temp.db).map((row) => row.id)).toEqual([card.id])
    expect(listAllCardImages(temp.db)).toHaveLength(1)
    expect(getAccount(temp.db, account.id)?.mt5_account_number).toBe(53_080_421)
  })

  it('is carried through a backup and a restore', () => {
    const account = createAccount(temp.db, makeAccount())
    const archived = setAccountArchived(temp.db, account.id, ARCHIVED_AT)
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, new Date('2026-10-09T00:00:00Z'))
    deleteAccount(temp.db, temp.mediaRoot, account.id)

    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, new Date('2026-10-09T01:00:00Z'))

    expect(listAccounts(temp.db)).toEqual([archived])
  })

  /** A backup from before 0016 has no `archived_at` key: every account comes back on the list (D-086). */
  it('restores a backup from before the archive existed with every account on the list', () => {
    createAccount(temp.db, makeAccount({ name: 'Older backup' }))
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, new Date('2026-10-09T00:00:00Z'))
    const [folder] = fs.readdirSync(backupsRoot)
    const file = path.join(backupsRoot, String(folder), 'journal.json')
    const written = JSON.parse(fs.readFileSync(file, 'utf8')) as { accounts: Record<string, unknown>[] }
    for (const row of written.accounts) delete row.archived_at
    fs.writeFileSync(file, JSON.stringify(written), 'utf8')

    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, new Date('2026-10-09T01:00:00Z'))

    expect(listAccounts(temp.db).map((row) => [row.name, row.archived_at])).toEqual([['Older backup', null]])
  })
})

describe('the routes', () => {
  it('archive and put back through POST, and 404 for an account that does not exist', async () => {
    const app = createApp({
      db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot,
      now: () => new Date('2026-10-08T21:50:00Z'),
    })
    const account = createAccount(temp.db, makeAccount())

    const archived = await app.request(`/api/accounts/${account.id}/archive`, { method: 'POST' })
    expect(archived.status).toBe(200)
    expect(((await archived.json()) as { archived_at: string }).archived_at).toBe(nowIsoWithOffset(new Date('2026-10-08T21:50:00Z')))

    const back = await app.request(`/api/accounts/${account.id}/unarchive`, { method: 'POST' })
    expect(((await back.json()) as { archived_at: string | null }).archived_at).toBeNull()

    expect((await app.request('/api/accounts/00000000-0000-4000-8000-999999999999/archive', { method: 'POST' })).status).toBe(404)
  })
})

describe('the MetaTrader login of an archived account', () => {
  /** It stays bound, so putting it back never collides — and the refusal says where the account went. */
  it('stays bound, and a second account on the login is refused with the way to find the archived one', () => {
    const old = createAccount(temp.db, makeAccount({ name: 'Alpari-MT5-Demo-53080421', mt5_account_number: 53_080_421 }))
    setAccountArchived(temp.db, old.id, ARCHIVED_AT)

    expect(() => createAccount(temp.db, makeAccount({ name: 'New', mt5_account_number: 53_080_421 }))).toThrow(
      /already linked to "Alpari-MT5-Demo-53080421"; that account is archived — put it back/,
    )
  })
})
