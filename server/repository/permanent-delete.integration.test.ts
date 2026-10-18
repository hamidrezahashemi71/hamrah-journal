import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { backupsHoldingCard, folderBytes } from '../backup/catalog.ts'
import { takeBackup } from '../backup/export.ts'
import { readBackupJournal } from '../backup/store.ts'
import { currentBalance, runningBalance } from '../domain/balance.ts'
import { createAccount } from './accounts.ts'
import { createCardImage, listAllCardImages } from './card-images.ts'
import { createCard, listAllCards, listBalanceAffectingCards } from './cards.ts'
import {
  countDeletedCards,
  countLinkedCards,
  deleteCard,
  deleteCardPermanently,
  getCardInAnyState,
  restoreCard,
} from './deleted-cards.ts'
import { makeAccount, makeCard, makeCardOfKind, makeImage, makeResultCard } from '../test-support/fixtures.ts'
import { listFilesRecursively, makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **Destroying a deleted card: the row, the image rows, the files — and nothing else** (14g, D-224).
 *
 * Real SQLite, a real media folder and real backups, because every claim here is about what the cascade and the disk
 * do. The ordering test makes the DELETE fail and then takes a backup — the failure the order exists to prevent.
 */

let temp: TempDb
let accountId: string

const OPENING = 1_000_000
const DELETED_AT = '2026-09-17T09:15:00+03:30'

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ initial_balance_minor: OPENING })).id
})

afterEach(() => {
  temp.cleanup()
})

const balance = (): number => currentBalance(OPENING, listBalanceAffectingCards(temp.db, accountId))

function writeFile(relativePath: string): void {
  const absolute = path.join(temp.mediaRoot, relativePath)
  fs.mkdirSync(path.dirname(absolute), { recursive: true })
  fs.writeFileSync(absolute, 'not really a png')
}

/** A card with two screenshots, each with its thumbnail on disk — four files. */
function aCardWithTwoImages() {
  const card = createCard(temp.db, makeCard(accountId), { by: 'owner' })
  const images = [0, 1].map((sort_index) => createCardImage(temp.db, makeImage(card.id, { sort_index }), { by: 'owner' }))
  for (const image of images) {
    writeFile(image.file_path)
    if (image.thumb_path !== null) writeFile(image.thumb_path)
  }
  return { card, images }
}

const backupAt = (iso: string) => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, new Date(iso))

describe('only a deleted card, and all of it', () => {
  it('refuses a live card — the row and its files stay', () => {
    const { card } = aCardWithTwoImages()
    expect(deleteCardPermanently(temp.db, temp.mediaRoot, card.id)).toBeNull()
    expect(getCardInAnyState(temp.db, card.id)).toEqual(card)
    expect(listFilesRecursively(temp.mediaRoot)).toHaveLength(4)
  })

  it('refuses a card that does not exist, and a second attempt', () => {
    const { card } = aCardWithTwoImages()
    deleteCard(temp.db, card.id, DELETED_AT)
    expect(deleteCardPermanently(temp.db, temp.mediaRoot, card.id)).toEqual({ images: 2 })
    expect(deleteCardPermanently(temp.db, temp.mediaRoot, card.id)).toBeNull()
  })

  it('takes the row, both image rows and all four files — and leaves another card alone', () => {
    const doomed = aCardWithTwoImages()
    const kept = aCardWithTwoImages()
    deleteCard(temp.db, doomed.card.id, DELETED_AT)

    expect(deleteCardPermanently(temp.db, temp.mediaRoot, doomed.card.id)).toEqual({ images: 2 })

    expect(getCardInAnyState(temp.db, doomed.card.id)).toBeNull()
    expect(listAllCards(temp.db).map((card) => card.id)).toEqual([kept.card.id])
    expect(listAllCardImages(temp.db).map((image) => image.card_id)).toEqual([kept.card.id, kept.card.id])
    const expected = kept.images.flatMap((image) => [image.file_path, image.thumb_path]).sort()
    expect(listFilesRecursively(temp.mediaRoot)).toEqual(expected)
  })
})

describe('rows first, then files', () => {
  /**
   * The DELETE is made to fail by a trigger the app never has. Had the files gone first, the image rows would now
   * point at nothing, and `writeBackup` — which copies without `force: false`, on purpose — would throw.
   */
  it('leaves every file in place when the delete fails, and the next backup completes', () => {
    const { card } = aCardWithTwoImages()
    deleteCard(temp.db, card.id, DELETED_AT)
    temp.db.exec(`CREATE TRIGGER refuse_delete BEFORE DELETE ON cards BEGIN SELECT RAISE(ABORT, 'refused by the test'); END`)

    expect(() => deleteCardPermanently(temp.db, temp.mediaRoot, card.id)).toThrow(/refused by the test/)

    expect(listFilesRecursively(temp.mediaRoot)).toHaveLength(4)
    expect(listAllCardImages(temp.db)).toHaveLength(2)
    expect(() => backupAt('2026-09-17T09:20:00+03:30')).not.toThrow()
  })

  /** A non-empty directory where a thumbnail should be makes `rmSync` refuse — the stand-in for a file Explorer holds open. */
  it('still destroys the card when a file will not go — the rest go, the stuck one is logged, and backups still work', () => {
    const { card, images } = aCardWithTwoImages()
    const [first, second] = images
    if (first?.thumb_path == null || second === undefined) throw new Error('fixture')
    fs.rmSync(path.join(temp.mediaRoot, first.thumb_path))
    fs.mkdirSync(path.join(temp.mediaRoot, first.thumb_path), { recursive: true })
    fs.writeFileSync(path.join(temp.mediaRoot, first.thumb_path, 'held'), 'open elsewhere')
    deleteCard(temp.db, card.id, DELETED_AT)
    const logged: string[] = []

    expect(deleteCardPermanently(temp.db, temp.mediaRoot, card.id, (message) => logged.push(message))).toEqual({ images: 2 })

    expect(getCardInAnyState(temp.db, card.id)).toBeNull()
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([`${first.thumb_path}/held`])
    expect(logged).toEqual([expect.stringContaining(first.thumb_path)])
    expect(() => backupAt('2026-09-17T09:20:00+03:30')).not.toThrow()
  })

  it('lets the next backup complete after a card with images is destroyed, and that backup does not hold it', () => {
    const { card } = aCardWithTwoImages()
    deleteCard(temp.db, card.id, DELETED_AT)
    deleteCardPermanently(temp.db, temp.mediaRoot, card.id)

    const result = backupAt('2026-09-17T09:20:00+03:30')
    const journal = readBackupJournal(result.backup)
    expect(journal.cards).toEqual([])
    expect(journal.card_images).toEqual([])
  })
})

describe('which backups still hold it', () => {
  it('counts the kept backups taken while the card existed, deleted or not, and names the oldest', () => {
    const { card } = aCardWithTwoImages()
    backupAt('2026-09-15T08:00:00+03:30')
    deleteCard(temp.db, card.id, DELETED_AT)
    backupAt('2026-09-17T09:16:00+03:30')

    expect(backupsHoldingCard(temp.backupsRoot, card.id)).toEqual({ holding: 2, kept: 7, oldest: '2026-09-15T08:00:00+03:30' })

    deleteCardPermanently(temp.db, temp.mediaRoot, card.id)
    backupAt('2026-09-17T09:30:00+03:30')
    // Destroying it changes no existing backup; the new one does not hold it.
    expect(backupsHoldingCard(temp.backupsRoot, card.id)).toEqual({ holding: 2, kept: 7, oldest: '2026-09-15T08:00:00+03:30' })
  })

  /** Written, deleted and destroyed after the day's backup: nothing holds it, and the dialog must say so. */
  it('is zero for a card no backup ever saw, and when there are no backups at all', () => {
    backupAt('2026-09-17T08:00:00+03:30')
    const { card } = aCardWithTwoImages()
    expect(backupsHoldingCard(temp.backupsRoot, card.id)).toEqual({ holding: 0, kept: 7, oldest: null })
    fs.rmSync(temp.backupsRoot, { recursive: true })
    expect(backupsHoldingCard(temp.backupsRoot, card.id)).toEqual({ holding: 0, kept: 7, oldest: null })
  })

  it('does not count a damaged backup', () => {
    const { card } = aCardWithTwoImages()
    const result = backupAt('2026-09-15T08:00:00+03:30')
    fs.writeFileSync(path.join(result.backup.directory, 'journal.json'), '{ not json')
    expect(backupsHoldingCard(temp.backupsRoot, card.id).holding).toBe(0)
  })
})

describe('the plan link', () => {
  /** The column is write-once and absent from the UPDATE, so once `SET NULL` fires nothing can put it back. */
  it('counts the live and the deleted trades recorded from a plan, and cuts both links for good', () => {
    const plan = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN), { by: 'owner' })
    const live = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.TRADE, { from_plan_card_id: plan.id }), { by: 'owner' })
    const shelved = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.TRADE, { from_plan_card_id: plan.id }), { by: 'owner' })
    createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.TRADE), { by: 'owner' })
    deleteCard(temp.db, shelved.id, DELETED_AT)
    deleteCard(temp.db, plan.id, DELETED_AT)

    expect(countLinkedCards(temp.db, plan.id)).toEqual({ live: 1, deleted: 1 })
    deleteCardPermanently(temp.db, temp.mediaRoot, plan.id)

    expect(getCardInAnyState(temp.db, live.id)?.from_plan_card_id).toBeNull()
    expect(restoreCard(temp.db, shelved.id)?.from_plan_card_id).toBeNull()
    expect(countLinkedCards(temp.db, plan.id)).toEqual({ live: 0, deleted: 0 })
  })

  /**
   * **The same count holds the plans drawn from an analysis** (0030, PLAN-1; `data-integrity-reviewer`, rule 6): destroying
   * the analysis clears `analysis_card_id` on each, live or deleted, and the dialog must have said so. Red first, against
   * this file alone: counted by `from_plan_card_id` only, the count was 0 and 0 while two plans lost their link.
   */
  it('counts the live and the deleted plans drawn from an analysis, and clears both links when it is destroyed', () => {
    const analysis = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.ANALYSIS), { by: 'owner' })
    const live = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, { analysis_card_id: analysis.id }), { by: 'owner' })
    const shelved = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, { analysis_card_id: analysis.id }), { by: 'owner' })
    createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN), { by: 'owner' })
    deleteCard(temp.db, shelved.id, DELETED_AT)
    deleteCard(temp.db, analysis.id, DELETED_AT)

    expect(countLinkedCards(temp.db, analysis.id)).toEqual({ live: 1, deleted: 1 })
    deleteCardPermanently(temp.db, temp.mediaRoot, analysis.id)

    // The plans stand on their own: everything else about each is as it was.
    expect(getCardInAnyState(temp.db, live.id)).toEqual({ ...live, analysis_card_id: null })
    expect(restoreCard(temp.db, shelved.id)?.analysis_card_id).toBeNull()
    expect(countLinkedCards(temp.db, analysis.id)).toEqual({ live: 0, deleted: 0 })
  })

  it('counts nothing for a card nothing was recorded from', () => {
    const note = createCard(temp.db, makeCard(accountId), { by: 'owner' })
    expect(countLinkedCards(temp.db, note.id)).toEqual({ live: 0, deleted: 0 })
  })
})

describe('the balance', () => {
  /**
   *   1,000,000 opening
   *   +  25,000  ->  1,025,000
   *   -   7,550  ->  (deleted: the balance already left it behind)
   *
   * 1,025,000 after the soft delete, and still 1,025,000 after the permanent one — the dialog's reassurance.
   */
  it('does not move when a deleted #result is destroyed — it moved when the card was deleted', () => {
    createCard(temp.db, makeResultCard(accountId, { occurred_at: '2026-09-09T10:00:00+03:30', profit_minor: 25_000 }), { by: 'owner' })
    const lost = createCard(temp.db, makeResultCard(accountId, { occurred_at: '2026-09-09T12:00:00+03:30', loss_minor: 7_550 }), { by: 'owner' })
    expect(balance()).toBe(1_017_450)

    deleteCard(temp.db, lost.id, DELETED_AT)
    expect(balance()).toBe(1_025_000)

    deleteCardPermanently(temp.db, temp.mediaRoot, lost.id)
    expect(balance()).toBe(1_025_000)
    const points = runningBalance(OPENING, listBalanceAffectingCards(temp.db, accountId))
    expect(points.map((point) => point.balance_after_minor)).toEqual([1_025_000])
  })
})

describe('the readout', () => {
  it('counts deleted cards only, and a destroyed one no longer', () => {
    const { card } = aCardWithTwoImages()
    createCard(temp.db, makeCard(accountId), { by: 'owner' })
    expect(countDeletedCards(temp.db)).toBe(0)
    deleteCard(temp.db, card.id, DELETED_AT)
    expect(countDeletedCards(temp.db)).toBe(1)
    deleteCardPermanently(temp.db, temp.mediaRoot, card.id)
    expect(countDeletedCards(temp.db)).toBe(0)
  })

  /** Four files of 16 bytes each, and nothing else under `media/`. */
  it('adds up every file under a folder, and is zero for a missing one', () => {
    aCardWithTwoImages()
    expect(folderBytes(temp.mediaRoot)).toBe(4 * 'not really a png'.length)
    expect(folderBytes(path.join(temp.dataRoot, 'nowhere'))).toBe(0)
  })
})
