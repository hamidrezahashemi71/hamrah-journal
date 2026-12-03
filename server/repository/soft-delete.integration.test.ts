import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { takeBackup } from '../backup/export.ts'
import { restoreNewestBackup } from '../backup/restore.ts'
import { currentBalance, runningBalance } from '../domain/balance.ts'
import { countAccountChildren, countJournal, createAccount, deleteAccount } from './accounts.ts'
import { createCardImage, listImagesByCard } from './card-images.ts'
import {
  CardLinkRefused,
  countCardsByDayInMonth,
  createCard,
  getCard,
  getMaxSortIndex,
  listAllCards,
  listBalanceAffectingCards,
  listCardsByDay,
  listCardsByMonth,
  updateCard,
} from './cards.ts'
import { listOpenPlans } from './open-plans.ts'
import { deleteCard, getCardInAnyState, listDeletedCardsByDay, restoreCard } from './deleted-cards.ts'
import { makeAccount, makeCard, makeCardOfKind, makeImage, makeResultCard } from '../test-support/fixtures.ts'
import { listFilesRecursively, makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **A deleted card is gone from every page and back on request, with everything it had** (14e, D-218).
 *
 * Against a real SQLite file and a real media directory, because the claims are about the database: that no cascade
 * fires, that the files stay, that the balance is derived without the deleted `#result` and with it again once it is
 * restored. Every expected balance is worked by hand in the comment above it (SPEC.md §6).
 */

let temp: TempDb
let accountId: string

const OPENING = 1_000_000
const DAY = '2026-09-09'
const DELETED_AT = '2026-09-16T21:40:00+03:30'

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ initial_balance_minor: OPENING })).id
})

afterEach(() => {
  temp.cleanup()
})

const balance = (): number => currentBalance(OPENING, listBalanceAffectingCards(temp.db, accountId))
const ids = (cards: readonly { id: string }[]): string[] => cards.map((card) => card.id)

function aPlan() {
  return createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN), { by: 'owner' })
}

function aTradeFrom(planId: string) {
  return createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.TRADE, { from_plan_card_id: planId }), { by: 'owner' })
}

function writeFile(relativePath: string): void {
  const absolute = path.join(temp.mediaRoot, relativePath)
  fs.mkdirSync(path.dirname(absolute), { recursive: true })
  fs.writeFileSync(absolute, 'not really a png')
}

describe('the balance, in both directions', () => {
  /**
   *   1,000,000 opening
   *   +  25,000  ->  1,025,000
   *   -   7,550  ->  1,017,450   <- deleted
   *   +   1,025  ->  1,018,475
   *
   * Without the second: 1,000,000 + 25,000 + 1,025 = 1,026,025, and the running column is 1,025,000 then 1,026,025.
   */
  it('moves when a #result is deleted, and comes back when it is restored', () => {
    createCard(temp.db, makeResultCard(accountId, { occurred_at: '2026-09-09T10:00:00+03:30', profit_minor: 25_000 }), { by: 'owner' })
    const doomed = createCard(temp.db, makeResultCard(accountId, { occurred_at: '2026-09-09T12:00:00+03:30', loss_minor: 7_550 }), { by: 'owner' })
    createCard(temp.db, makeResultCard(accountId, { occurred_at: '2026-09-09T14:00:00+03:30', profit_minor: 1_025 }), { by: 'owner' })
    expect(balance()).toBe(1_018_475)

    deleteCard(temp.db, doomed.id, DELETED_AT)
    expect(balance()).toBe(1_026_025)
    const after = runningBalance(OPENING, listBalanceAffectingCards(temp.db, accountId))
    expect(after.map((point) => point.balance_after_minor)).toEqual([1_025_000, 1_026_025])

    restoreCard(temp.db, doomed.id)
    expect(balance()).toBe(1_018_475)
    const back = runningBalance(OPENING, listBalanceAffectingCards(temp.db, accountId))
    expect(back.map((point) => point.balance_after_minor)).toEqual([1_025_000, 1_017_450, 1_018_475])
  })
})

describe('what a page reads does not include a deleted card', () => {
  it('is absent from the card, the day, the month and the day-tab counts — and back after a restore', () => {
    const kept = createCard(temp.db, makeCard(accountId, { day: DAY }), { by: 'owner' })
    const gone = createCard(temp.db, makeCard(accountId, { day: DAY, sort_index: 1 }), { by: 'owner' })
    const alone = createCard(temp.db, makeCard(accountId, { day: '2026-09-10' }), { by: 'owner' })

    deleteCard(temp.db, gone.id, DELETED_AT)
    deleteCard(temp.db, alone.id, DELETED_AT)

    expect(getCard(temp.db, gone.id)).toBeNull()
    expect(ids(listCardsByDay(temp.db, accountId, DAY))).toEqual([kept.id])
    expect(ids(listCardsByMonth(temp.db, accountId, '2026-09'))).toEqual([kept.id])
    // A day whose only card is deleted has no tab count at all, as a day he never wrote in.
    expect(countCardsByDayInMonth(temp.db, accountId, '2026-09')).toEqual([{ day: DAY, count: 1 }])

    restoreCard(temp.db, gone.id)
    expect(getCard(temp.db, gone.id)).toEqual(gone)
    expect(ids(listCardsByDay(temp.db, accountId, DAY))).toEqual([kept.id, gone.id])
    expect(countCardsByDayInMonth(temp.db, accountId, '2026-09')).toEqual([{ day: DAY, count: 2 }])
  })

  it('lists a day’s deleted cards, and only that day’s', () => {
    const gone = createCard(temp.db, makeCard(accountId, { day: DAY }), { by: 'owner' })
    createCard(temp.db, makeCard(accountId, { day: DAY, sort_index: 1 }), { by: 'owner' })
    const elsewhere = createCard(temp.db, makeCard(accountId, { day: '2026-09-10' }), { by: 'owner' })
    deleteCard(temp.db, gone.id, DELETED_AT)
    deleteCard(temp.db, elsewhere.id, DELETED_AT)

    expect(listDeletedCardsByDay(temp.db, accountId, DAY)).toEqual([{ ...gone, deleted_at: DELETED_AT }])
  })

  it('cannot be edited — the patch finds no card', () => {
    const gone = createCard(temp.db, makeCard(accountId), { by: 'owner' })
    deleteCard(temp.db, gone.id, DELETED_AT)
    expect(updateCard(temp.db, gone.id, { body: 'edited while deleted' }, DELETED_AT, { by: 'owner' })).toBeNull()
    expect(getCardInAnyState(temp.db, gone.id)?.body).toBe(gone.body)
  })
})

describe('the open plans — both sides of the join', () => {
  it('drops a deleted plan, and lists it again when it is restored', () => {
    const plan = aPlan()
    deleteCard(temp.db, plan.id, DELETED_AT)
    expect(listOpenPlans(temp.db, accountId)).toEqual([])
    restoreCard(temp.db, plan.id)
    expect(ids(listOpenPlans(temp.db, accountId))).toEqual([plan.id])
  })

  /** Deleting the trade reopened the plan when the delete was real; a mark must do the same, or the plan is stuck. */
  it('reopens a plan whose trade is deleted, and closes it again when the trade is restored', () => {
    const plan = aPlan()
    const trade = aTradeFrom(plan.id)
    expect(listOpenPlans(temp.db, accountId)).toEqual([])

    deleteCard(temp.db, trade.id, DELETED_AT)
    expect(ids(listOpenPlans(temp.db, accountId))).toEqual([plan.id])

    restoreCard(temp.db, trade.id)
    expect(listOpenPlans(temp.db, accountId)).toEqual([])
  })

  it('keeps a plan closed while any of its trades is live', () => {
    const plan = aPlan()
    const first = aTradeFrom(plan.id)
    aTradeFrom(plan.id)
    deleteCard(temp.db, first.id, DELETED_AT)
    expect(listOpenPlans(temp.db, accountId)).toEqual([])
  })
})

describe('the link from a trade to its plan', () => {
  /** The incident's own shape: a plan deleted by mistake, and the trade recorded from it. */
  it('survives deleting the plan, and still points at it once the plan is restored', () => {
    const plan = aPlan()
    const trade = aTradeFrom(plan.id)

    deleteCard(temp.db, plan.id, DELETED_AT)
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)

    restoreCard(temp.db, plan.id)
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)
    expect(getCard(temp.db, plan.id)).toEqual(plan)
  })

  it('refuses a new trade recorded from a deleted plan, but lets a restore put one back', () => {
    const plan = aPlan()
    deleteCard(temp.db, plan.id, DELETED_AT)

    const fresh = makeCardOfKind(accountId, CARD_KINDS.TRADE, { from_plan_card_id: plan.id })
    expect(() => createCard(temp.db, fresh, { by: 'owner' })).toThrow(CardLinkRefused)
    expect(getCardInAnyState(temp.db, fresh.id)).toBeNull()

    expect(createCard(temp.db, fresh, 'as-recorded').from_plan_card_id).toBe(plan.id)
  })
})

describe('the images, rows and files', () => {
  it('keeps every image row and every file through a delete, and the card has them all after a restore', () => {
    const card = createCard(temp.db, makeCard(accountId), { by: 'owner' })
    const images = [makeImage(card.id), makeImage(card.id, { sort_index: 1 })]
    for (const image of images) {
      createCardImage(temp.db, image, { by: 'owner' })
      writeFile(image.file_path)
      writeFile(image.thumb_path ?? '')
    }
    const files = listFilesRecursively(temp.mediaRoot)
    expect(files).toHaveLength(4)

    expect(deleteCard(temp.db, card.id, DELETED_AT)).toBe(2)
    expect(listImagesByCard(temp.db, card.id)).toEqual(images)
    expect(listFilesRecursively(temp.mediaRoot)).toEqual(files)

    restoreCard(temp.db, card.id)
    expect(listImagesByCard(temp.db, card.id)).toEqual(images)
    expect(listFilesRecursively(temp.mediaRoot)).toEqual(files)
  })

  /** The one delete that is still real takes deleted cards with it — rows and files — and says so first. */
  it('goes with its account, and the account’s count included it', () => {
    const card = createCard(temp.db, makeCard(accountId), { by: 'owner' })
    const image = makeImage(card.id)
    createCardImage(temp.db, image, { by: 'owner' })
    writeFile(image.file_path)
    writeFile(image.thumb_path ?? '')
    deleteCard(temp.db, card.id, DELETED_AT)

    expect(countAccountChildren(temp.db, accountId)).toEqual({ cards: 1, images: 1, reviews: 0, price_alerts: 0, contexts: 0, reminders: 0, tags: 0, revisions: 1, moods: 0, day_ends: 0, pauses: 0, chart_levels: 0, executor_orders: 0, settlements: 0, live_orders: 0, wait_tasks: 0, ai_days: 0, lessons: 0, routines: 0, tagged_lessons: 0 })
    expect(deleteAccount(temp.db, temp.mediaRoot, accountId)).toEqual({ cards: 1, images: 1, reviews: 0, price_alerts: 0, contexts: 0, reminders: 0, tags: 0, revisions: 1, moods: 0, day_ends: 0, pauses: 0, chart_levels: 0, executor_orders: 0, settlements: 0, live_orders: 0, wait_tasks: 0, ai_days: 0, lessons: 0, routines: 0, tagged_lessons: 0 })
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([])
  })
})

describe('the mark itself', () => {
  it('records the instant given, and a restore clears it without touching updated_at', () => {
    const card = createCard(temp.db, makeCard(accountId), { by: 'owner' })
    deleteCard(temp.db, card.id, DELETED_AT)
    expect(getCardInAnyState(temp.db, card.id)?.deleted_at).toBe(DELETED_AT)

    expect(restoreCard(temp.db, card.id)).toEqual(card)
  })

  it('answers null for a second delete, for restoring a live card, and for a card that does not exist', () => {
    const card = createCard(temp.db, makeCard(accountId), { by: 'owner' })
    expect(restoreCard(temp.db, card.id)).toBeNull()
    expect(deleteCard(temp.db, card.id, DELETED_AT)).toBe(0)
    expect(deleteCard(temp.db, card.id, '2026-09-17T09:00:00+03:30')).toBeNull()
    expect(getCardInAnyState(temp.db, card.id)?.deleted_at).toBe(DELETED_AT)
    expect(deleteCard(temp.db, '00000000-0000-4000-8000-000000000404', DELETED_AT)).toBeNull()
    expect(restoreCard(temp.db, '00000000-0000-4000-8000-000000000404')).toBeNull()
  })

  it.each(['yesterday', '5', '2026-09-16', '2026-09-16 10:00', '2026-09-16T10:00:00', '2026-09-16T99:00:00+03:30'])(
    'is refused at the table: %s is not an instant with its offset',
    (value) => {
      const card = createCard(temp.db, makeCard(accountId), { by: 'owner' })
      const write = temp.db.prepare('UPDATE cards SET deleted_at = ? WHERE id = ?')
      expect(() => write.run(value, card.id)).toThrow(/CHECK constraint failed/)
    },
  )

  it.each([DELETED_AT, '2026-09-16T18:10:00.123Z', '2026-09-16T10:00:00-05:00'])('is accepted at the table: %s', (value) => {
    const card = createCard(temp.db, makeCard(accountId), { by: 'owner' })
    temp.db.prepare('UPDATE cards SET deleted_at = ? WHERE id = ?').run(value, card.id)
    expect(getCardInAnyState(temp.db, card.id)?.deleted_at).toBe(value)
  })

  /** A card written after one was deleted goes after it, so restoring the deleted one collides with nothing. */
  it('keeps the deleted card’s place in the day', () => {
    const gone = createCard(temp.db, makeCard(accountId, { day: DAY, sort_index: 3 }), { by: 'owner' })
    deleteCard(temp.db, gone.id, DELETED_AT)
    expect(getMaxSortIndex(temp.db, accountId, DAY)).toBe(3)
  })
})

describe('a backup and a restore', () => {
  const AT = new Date('2026-09-17T08:00:00Z')
  const LATER = new Date('2026-09-17T09:00:00Z')

  it('carries deleted cards as deleted, with their instant and the live trade’s link to its deleted plan', () => {
    const plan = aPlan()
    const trade = aTradeFrom(plan.id)
    deleteCard(temp.db, plan.id, DELETED_AT)
    const before = listAllCards(temp.db)
    expect(countJournal(temp.db).cards).toBe(2)

    takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, AT)
    restoreNewestBackup(temp.db, temp.backupsRoot, temp.mediaRoot, LATER)

    expect(listAllCards(temp.db)).toEqual(before)
    expect(getCard(temp.db, plan.id)).toBeNull()
    expect(getCardInAnyState(temp.db, plan.id)?.deleted_at).toBe(DELETED_AT)
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)
    expect(listOpenPlans(temp.db, accountId)).toEqual([])
  })

  /** D-086's reason, a fourth time: a backup from before 0007 has no `deleted_at` key and must still restore. */
  it('restores a backup from before the soft delete existed, with every card live', () => {
    const card = createCard(temp.db, makeCard(accountId), { by: 'owner' })
    takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, AT)

    const [folder] = fs.readdirSync(temp.backupsRoot)
    const file = path.join(temp.backupsRoot, String(folder), 'journal.json')
    const written = JSON.parse(fs.readFileSync(file, 'utf8')) as { cards: Record<string, unknown>[] }
    for (const row of written.cards) delete row.deleted_at
    fs.writeFileSync(file, JSON.stringify(written), 'utf8')

    restoreNewestBackup(temp.db, temp.backupsRoot, temp.mediaRoot, LATER)
    expect(getCard(temp.db, card.id)).toEqual(card)
  })
})
