import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { BACKUP_FORMAT_VERSION } from '../../shared/schemas/backup.ts'
import { openDb } from '../db/connection.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { createCardImage, listAllCardImages } from '../repository/card-images.ts'
import { createCard, listAllCards } from '../repository/cards.ts'
import { writeMediaFile } from '../media/storage.ts'
import { makeAccount, makeCard, makeCardOfKind, makeImage } from '../test-support/fixtures.ts'
import { listFilesRecursively, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup, takeBackupIfChanged } from './export.ts'
import { previewRestore, restoreNewestBackup, snapshotRoot } from './restore.ts'
import { BACKUPS_KEPT, listBackups, newestBackup, readBackupJournal } from './store.ts'

/**
 * Backup and restore, against a real SQLite file and a real media directory.
 *
 * Every expected value here was written by hand before the code produced it. The important ones
 * are not the happy path: they are the no-checkpoint case, the missing-file refusal, and the
 * sweep — three ways a backup can look like it worked and not have.
 */

let temp: TempDb
let backupsRoot: string

const AT = new Date('2026-09-12T11:30:00Z')
const LATER = new Date('2026-09-12T12:45:00Z')

beforeEach(() => {
  temp = makeTempDb()
  backupsRoot = path.join(path.dirname(temp.dbFile), 'backups')
})

afterEach(() => {
  temp.cleanup()
})

/** An account with one card and one image whose two files really exist on disk. */
function seedJournalWithImage(): { accountId: string; cardId: string; paths: string[] } {
  const account = createAccount(temp.db, makeAccount())
  const card = createCard(temp.db, makeCard(account.id), { by: 'owner' })
  const image = createCardImage(temp.db, makeImage(card.id), { by: 'owner' })

  writeMediaFile(temp.mediaRoot, image.file_path, new Uint8Array([0x89, 0x50, 0x4e, 0x47]))
  writeMediaFile(temp.mediaRoot, image.thumb_path ?? '', new Uint8Array([0x52, 0x49, 0x46, 0x46]))

  return {
    accountId: account.id,
    cardId: card.id,
    paths: [image.file_path, image.thumb_path ?? ''],
  }
}

describe('taking a backup', () => {
  it('writes the rows and every file they point at', () => {
    const { paths } = seedJournalWithImage()

    const result = takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)

    expect(result).toMatchObject({ accounts: 1, cards: 1, images: 1 })

    const journal = readBackupJournal({ name: result.backup.name, directory: result.backup.directory })
    expect(journal.format_version).toBe(BACKUP_FORMAT_VERSION)
    expect(journal.accounts).toHaveLength(1)
    expect(journal.cards).toHaveLength(1)
    expect(journal.card_images).toHaveLength(1)

    // Both files, at the same relative paths the rows carry.
    expect(listFilesRecursively(path.join(result.backup.directory, 'media'))).toEqual(
      [...paths].sort(),
    )
  })

  /**
   * **The one that justifies the whole design.**
   *
   * The journal runs in WAL mode, so committed rows sit in `hamrah.db-wal` until a checkpoint.
   * On the real journal that meant `hamrah.db` showed 1 account while 68 more lived in a `-wal`
   * two days newer. A backup that copies the database file alone is silently stale, and a stale
   * backup is indistinguishable from a good one until the day it is needed.
   *
   * So: write a row, take a backup with **no** checkpoint in between, restore it, and the row is
   * there. This passes because the export reads through the open connection rather than off the
   * file — and it is here to fail loudly the day someone "optimises" that into a file copy.
   */
  it('includes rows still sitting in the WAL, with no checkpoint in between', () => {
    expect(temp.db.pragma('journal_mode', { simple: true })).toBe('wal')

    const account = createAccount(temp.db, makeAccount({ name: 'Written into the WAL' }))

    // Deliberately NO `wal_checkpoint` here.
    //
    // Prove the premise rather than assume it: copy `test.db` **on its own**, the way a
    // file-copy backup would, and open the copy. It is a valid SQLite database, it opens without
    // complaint, and the account is not in it — which is exactly how the real journal showed one
    // account while sixty-eight more sat in a `-wal` two days newer.
    const fileOnlyCopy = `${temp.dbFile}.file-only`
    fs.copyFileSync(temp.dbFile, fileOnlyCopy)
    const stale = openDb(fileOnlyCopy)
    let namesInFileOnlyCopy: string[]
    try {
      // A missing table counts as "not there" just as much as a missing row — this copy is so
      // far behind that even the migrations are still in the `-wal`.
      namesInFileOnlyCopy = (stale.prepare('SELECT name FROM accounts').all() as { name: string }[])
        .map((row) => row.name)
    } catch {
      namesInFileOnlyCopy = []
    } finally {
      stale.close()
    }

    // The pair is the point: the live connection sees the row, the copied file does not.
    expect(listAccounts(temp.db).map((row) => row.name)).toContain('Written into the WAL')
    expect(
      namesInFileOnlyCopy,
      'a file-copy backup would have silently missed this row — which is the bug this design avoids',
    ).not.toContain('Written into the WAL')

    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)

    // Empty the journal, then put the backup back.
    temp.db.prepare('DELETE FROM accounts').run()
    expect(listAccounts(temp.db)).toHaveLength(0)

    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    expect(listAccounts(temp.db).map((row) => row.name)).toEqual(['Written into the WAL'])
    expect(listAccounts(temp.db)[0]?.id).toBe(account.id)
  })

  it('keeps only the newest few, so a backup taken after a mistake cannot destroy them all', () => {
    createAccount(temp.db, makeAccount())

    for (let index = 0; index < BACKUPS_KEPT + 2; index += 1) {
      takeBackup(temp.db, backupsRoot, temp.mediaRoot, new Date(AT.getTime() + index * 60_000))
    }

    expect(listBackups(backupsRoot)).toHaveLength(BACKUPS_KEPT)
  })

  it('leaves no temp folder behind, and the newest is the most recent one taken', () => {
    createAccount(temp.db, makeAccount())

    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)
    const second = takeBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    expect(newestBackup(backupsRoot)?.name).toBe(second.backup.name)
    expect(fs.readdirSync(backupsRoot).filter((name) => name.startsWith('.tmp-'))).toEqual([])
  })
})

/**
 * **A press that would write the same journal again writes nothing** (21C, the owner's finding: the button
 * wrote a new folder every time, identical to the last).
 *
 * The thing being protected is the rotation. Seven are kept and each copies every screenshot in full, so
 * three idle presses push the copy he actually needs out of the seven — CLAUDE.md priority 2 and the disk
 * pointing the same way.
 */
describe('a backup that would be identical to the last', () => {
  it('writes nothing and names the one that already holds it', () => {
    seedJournalWithImage()
    const first = takeBackupIfChanged(temp.db, backupsRoot, temp.mediaRoot, AT)
    expect(first.written).toBe(true)

    const again = takeBackupIfChanged(temp.db, backupsRoot, temp.mediaRoot, LATER)
    expect(again.written).toBe(false)
    expect(again.written === false && again.latest.created_at).toBe(
      first.written === true ? first.result.created_at : '',
    )
    expect(listBackups(backupsRoot)).toHaveLength(1)
  })

  /** Every kind of change there is: a row added, a row edited, a row removed, an image added. */
  it('writes when anything at all has changed', () => {
    const { accountId, cardId } = seedJournalWithImage()
    takeBackupIfChanged(temp.db, backupsRoot, temp.mediaRoot, AT)

    createCard(temp.db, makeCard(accountId, { body: 'written after the backup' }), { by: 'owner' })
    expect(takeBackupIfChanged(temp.db, backupsRoot, temp.mediaRoot, LATER).written).toBe(true)

    // Files as well as the row: a row pointing at nothing is a damaged journal, which `writeBackup`
    // rightly refuses to copy around — and that is a different test, below.
    const image = createCardImage(temp.db, makeImage(cardId), { by: 'owner' })
    writeMediaFile(temp.mediaRoot, image.file_path, new Uint8Array([0x89, 0x50, 0x4e, 0x47]))
    writeMediaFile(temp.mediaRoot, image.thumb_path ?? '', new Uint8Array([0x52, 0x49, 0x46, 0x46]))
    expect(
      takeBackupIfChanged(temp.db, backupsRoot, temp.mediaRoot, new Date(LATER.getTime() + 60_000)).written,
    ).toBe(true)

    deleteAccount(temp.db, temp.mediaRoot, accountId)
    expect(
      takeBackupIfChanged(temp.db, backupsRoot, temp.mediaRoot, new Date(LATER.getTime() + 120_000)).written,
    ).toBe(true)
  })

  /**
   * **The timestamp inside the newest backup is not what is compared**, so a journal that has not changed
   * since a backup taken days ago is still recognised as unchanged. `created_at` and `trigger` are exactly
   * the two fields a second press of an unchanged journal would differ in.
   */
  it('ignores when the other backup was taken, and why', () => {
    seedJournalWithImage()
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT, 'daily')

    const press = takeBackupIfChanged(temp.db, backupsRoot, temp.mediaRoot, new Date('2026-09-20T09:00:00Z'))
    expect(press.written).toBe(false)
  })

  /**
   * **A newest backup that cannot be read is a reason to WRITE one** — never a reason to decide there is
   * nothing to do. This is the case where skipping would be silent data loss: a damaged copy on disk and a
   * button that answers "nothing to save".
   */
  it('writes when the newest backup cannot be read', () => {
    seedJournalWithImage()
    const first = takeBackupIfChanged(temp.db, backupsRoot, temp.mediaRoot, AT)
    const folder = first.written === true ? first.result.backup.directory : ''
    fs.writeFileSync(path.join(folder, 'journal.json'), '{ not json')

    expect(takeBackupIfChanged(temp.db, backupsRoot, temp.mediaRoot, LATER).written).toBe(true)
    expect(listBackups(backupsRoot)).toHaveLength(2)
  })

  it('writes the first backup there has ever been', () => {
    seedJournalWithImage()
    expect(takeBackupIfChanged(temp.db, backupsRoot, temp.mediaRoot, AT).written).toBe(true)
  })
})

describe('restoring', () => {
  it('replaces the whole journal and reports what it replaced', () => {
    createAccount(temp.db, makeAccount({ name: 'In the backup' }))
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)

    // Now diverge: a second account that the backup knows nothing about.
    createAccount(temp.db, makeAccount({ name: 'Written after the backup' }))
    expect(listAccounts(temp.db)).toHaveLength(2)

    const result = restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    expect(result.restored).toEqual({ accounts: 1, cards: 0, images: 0 })
    expect(result.replaced).toEqual({ accounts: 2, cards: 0, images: 0 })
    expect(listAccounts(temp.db).map((row) => row.name)).toEqual(['In the backup'])
  })

  /** The thresholds are rows like any other: taken out, deleted, put back, unchanged (D-138). */
  it('carries an account’s thresholds through a backup and a restore', () => {
    const account = createAccount(temp.db, makeAccount({ risk_pct_max_bp: 150, rr_min_hundredths: 250 }))
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)
    deleteAccount(temp.db, temp.mediaRoot, account.id)

    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    expect(listAccounts(temp.db)).toEqual([account])
  })

  /**
   * **A `#balance` card comes back whole** (23B-4, `scope-warden`'s redirect for the reviewer): its signed amount, its
   * ticket and the broker's stamp — the money a backup that dropped `amount_minor` would silently take out of the
   * balance, or a restore would refuse the whole file over.
   */
  it('carries a deposit and a withdrawal through a backup and a restore, amount, ticket and stamp included', () => {
    const account = createAccount(temp.db, makeAccount())
    const deposit = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.BALANCE, { amount_minor: 50_000, mt5_ticket: 'DEAL:400000001' }), { by: 'owner' })
    const withdrawal = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.BALANCE, { amount_minor: -20_000, mt5_ticket: 'DEAL:400000002' }), { by: 'owner' })
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)
    deleteAccount(temp.db, temp.mediaRoot, account.id)

    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    const byId = (cards: readonly { id: string }[]) => [...cards].sort((a, b) => a.id.localeCompare(b.id))
    expect(byId(listAllCards(temp.db))).toEqual(byId([deposit, withdrawal]))
  })

  /**
   * **A backup written before migration 0005 still restores** (D-138). Its accounts carry no threshold
   * keys, and the format version did not move — so the row schema's `default(null)` is the only thing
   * standing between an older backup and a refusal. Absent reads as "no threshold", which is the truth
   * of a journal that had none.
   */
  it('restores a backup from before the thresholds existed, with none set', () => {
    createAccount(temp.db, makeAccount({ name: 'Older backup', risk_pct_max_bp: 100, rr_min_hundredths: 200 }))
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)

    const [folder] = fs.readdirSync(backupsRoot)
    const file = path.join(backupsRoot, String(folder), 'journal.json')
    const written = JSON.parse(fs.readFileSync(file, 'utf8')) as { accounts: Record<string, unknown>[] }
    for (const account of written.accounts) {
      delete account.risk_pct_max_bp
      delete account.rr_min_hundredths
    }
    fs.writeFileSync(file, JSON.stringify(written), 'utf8')

    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    const [restored] = listAccounts(temp.db)
    expect(restored?.name).toBe('Older backup')
    expect(restored?.risk_pct_max_bp).toBeNull()
    expect(restored?.rr_min_hundredths).toBeNull()
  })

  it('brings back the image files, not just the rows', () => {
    const { paths } = seedJournalWithImage()
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)

    // Delete everything the way the app would: rows, then files.
    temp.db.prepare('DELETE FROM accounts').run()
    for (const relativePath of paths) fs.rmSync(path.join(temp.mediaRoot, relativePath))
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([])

    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    expect(listAllCardImages(temp.db)).toHaveLength(1)
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([...paths].sort())
  })

  /**
   * The sweep, in the case that breaks the naive version.
   *
   * Restoring a backup of the *current* state — which is exactly what undoing a recent mistake
   * looks like — gives an old path set and a new path set that are identical. Unlinking "the old
   * files" would delete the files the restore had just copied in, leaving every restored row
   * pointing at nothing: a restore that reports success and destroys the screenshots.
   */
  it('restoring onto a backup of itself leaves every file in place', () => {
    const { paths } = seedJournalWithImage()
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)

    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    expect(listFilesRecursively(temp.mediaRoot)).toEqual([...paths].sort())
    expect(listAllCardImages(temp.db)).toHaveLength(1)
    for (const relativePath of paths) {
      expect(fs.existsSync(path.join(temp.mediaRoot, relativePath)), relativePath).toBe(true)
    }
  })

  it('sweeps files the restored journal no longer uses', () => {
    // Back up an empty journal, then add an image, then restore the empty one.
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)
    const { paths } = seedJournalWithImage()
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([...paths].sort())

    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    expect(listAllCardImages(temp.db)).toHaveLength(0)
    expect(listFilesRecursively(temp.mediaRoot), 'no orphaned files').toEqual([])
  })

  /**
   * The refusal the feature exists for. A backup whose media went missing would restore rows
   * pointing at nothing — broken images, and a success message.
   */
  it('refuses a backup with a missing image file, and changes nothing', () => {
    seedJournalWithImage()
    const result = takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)

    const journal = readBackupJournal(result.backup)
    const victim = journal.card_images[0]?.file_path ?? ''
    fs.rmSync(path.join(result.backup.directory, 'media', victim))

    // Diverge, so "changed nothing" is a claim with teeth.
    createAccount(temp.db, makeAccount({ name: 'Still here afterwards' }))
    const before = listAccounts(temp.db).map((row) => row.name)

    expect(() => restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)).toThrow(
      /missing 1 of its 2 image files/,
    )

    expect(listAccounts(temp.db).map((row) => row.name)).toEqual(before)
    expect(listAllCards(temp.db)).toHaveLength(1)
    expect(listAllCardImages(temp.db)).toHaveLength(1)
  })

  it('refuses a damaged journal.json without touching the journal', () => {
    createAccount(temp.db, makeAccount())
    const result = takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)
    fs.writeFileSync(path.join(result.backup.directory, 'journal.json'), '{ not json')

    expect(() => restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)).toThrow(
      /not valid JSON/,
    )
    expect(listAccounts(temp.db)).toHaveLength(1)
  })

  /**
   * A duplicate id is refused at validation, **before** any file is copied.
   *
   * The primary key would refuse it anyway — but only at step 4, inside the transaction, after
   * the restore had already written image files to disk. Nothing would be lost (the rows roll
   * back, the catch sweeps) but the file's own promise that nothing is touched until validation
   * passes would be false, and the person would get `SQLITE_CONSTRAINT_PRIMARYKEY` instead of a
   * sentence. Found by `data-integrity-reviewer`.
   */
  it('refuses a journal.json that lists the same card twice, before touching the disk', () => {
    const { paths } = seedJournalWithImage()
    const result = takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)

    const file = path.join(result.backup.directory, 'journal.json')
    const journal = JSON.parse(fs.readFileSync(file, 'utf8')) as { cards: unknown[] }
    journal.cards = [journal.cards[0], journal.cards[0]]
    fs.writeFileSync(file, JSON.stringify(journal))

    expect(() => restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)).toThrow(
      /cards contains .* twice/,
    )

    // Untouched: the journal, and the disk. Nothing was copied and nothing was swept.
    expect(listAllCards(temp.db)).toHaveLength(1)
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([...paths].sort())
    expect(newestBackup(snapshotRoot(backupsRoot)), 'refused before the snapshot step').toBeNull()
  })

  it('refuses a journal.json whose cards point at an account it does not carry', () => {
    createAccount(temp.db, makeAccount())
    const result = takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)

    const file = path.join(result.backup.directory, 'journal.json')
    const journal = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    journal.cards = [makeCard('acc00000-0000-4000-8000-000000009999')]
    fs.writeFileSync(file, JSON.stringify(journal))

    expect(() => restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)).toThrow(
      /which is not in this backup/,
    )
    expect(listAllCards(temp.db)).toHaveLength(0)
  })

  it('snapshots what it is about to destroy, before destroying it', () => {
    createAccount(temp.db, makeAccount({ name: 'In the backup' }))
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)
    createAccount(temp.db, makeAccount({ name: 'About to be replaced' }))

    const result = restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    const snapshot = newestBackup(snapshotRoot(backupsRoot))
    expect(snapshot?.name).toBe(result.snapshot)
    expect(readBackupJournal(snapshot!).accounts.map((row) => row.name).sort()).toEqual([
      'About to be replaced',
      'In the backup',
    ])
  })

  /**
   * **The failure path, which nothing exercised until `data-integrity-reviewer` said so.**
   *
   * Every other restore test here either succeeds end to end or is refused at step 1, before a
   * single byte moves. So the `catch` that cleans up after a part-way failure was correct by
   * reading only — which is the D-060 shape exactly: a claim the suite appears to cover and does
   * not. This makes the copy loop fail on its second file, with the sets arranged so the
   * subtraction has something to get wrong:
   *
   *   old (in the journal now) = B's two files
   *   new (in the backup)      = A's two files       — disjoint, so a wrong sweep is visible
   *
   * A1 is copied, A2 throws. The right answer is: the journal is untouched, A1 — which nothing
   * now points at — is removed, and B's two files, which the surviving journal still needs, are
   * not. The transaction shares this `catch`, so this covers that route in too.
   */
  it('a failure part way through copies puts everything back as it was', () => {
    // A: in the backup, and then gone from the journal.
    const first = seedJournalWithImage()
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)
    deleteAccount(temp.db, temp.mediaRoot, first.accountId)

    // B: in the journal now, and not in the backup.
    const second = seedJournalWithImage()
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([...second.paths].sort())

    // Fail the SECOND copy *into the media root*, which is the restore's own copy loop.
    //
    // Not simply "the second copy": step 2 takes the pre-restore snapshot, which copies B's two
    // files OUT of the media root, so an untargeted counter trips there instead and tests a
    // different failure entirely. Discriminating on the destination is what keeps this test about
    // the step it claims to be about.
    const realCopy = fs.copyFileSync.bind(fs)
    let copiesIntoMedia = 0
    const spy = vi.spyOn(fs, 'copyFileSync').mockImplementation((from, to) => {
      if (String(to).startsWith(temp.mediaRoot)) {
        copiesIntoMedia += 1
        if (copiesIntoMedia === 2) throw new Error('disk full')
      }
      realCopy(from, to)
    })

    try {
      expect(() => restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)).toThrow(
        /disk full/,
      )
    } finally {
      spy.mockRestore()
    }

    // The journal is exactly what it was: B, untouched.
    expect(listAccounts(temp.db).map((row) => row.id)).toEqual([second.accountId])
    expect(listAllCardImages(temp.db)).toHaveLength(1)

    // And the disk is exactly what it was: B's files kept, A's half-copy removed.
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([...second.paths].sort())

    // The snapshot taken before the attempt is the way back, and it is really there.
    const snapshot = newestBackup(snapshotRoot(backupsRoot))
    expect(snapshot).not.toBeNull()
    expect(readBackupJournal(snapshot!).accounts.map((row) => row.id)).toEqual([second.accountId])
  })

  it('says there is nothing to restore rather than emptying the journal', () => {
    createAccount(temp.db, makeAccount())

    expect(() => restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, AT)).toThrow(
      /no backup to restore/,
    )
    expect(listAccounts(temp.db)).toHaveLength(1)
  })
})

describe('the restore preview', () => {
  it('states the true counts on both sides', () => {
    seedJournalWithImage()
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)
    createAccount(temp.db, makeAccount({ name: 'Added since' }))

    const preview = previewRestore(temp.db, backupsRoot)

    expect(preview.backup).toMatchObject({ accounts: 1, cards: 1, images: 1 })
    expect(preview.journal).toEqual({ accounts: 2, cards: 1, images: 1 })
  })

  it('reports no backup rather than pretending there is one', () => {
    expect(previewRestore(temp.db, backupsRoot)).toEqual({
      backup: null,
      journal: { accounts: 0, cards: 0, images: 0 },
    })
  })
})
