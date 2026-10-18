import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { BACKUP_FORMAT_VERSION, BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard, getCard, listAllCards } from '../repository/cards.ts'
import { cardBefore0030 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreNewestBackup } from './restore.ts'

/**
 * **A backup that holds a trade recorded from a plan must restore.** Found while planning 11c′,
 * before anything could write the link.
 *
 * `from_plan_card_id` is a foreign key to `cards` itself, checked on every INSERT, and `journal.json`
 * lists cards by account, day, position and id — an order that knows nothing about references. A
 * trade filed on an earlier day tab than its plan is listed first, and inserting it first meets a plan
 * that is not there yet: the restore refuses a perfectly good backup. `linkedCardsLast` is the fix;
 * this is the test that fails without it.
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

describe('restoring a trade and the plan it was recorded from', () => {
  it('restores the link even when the trade is listed before its plan', () => {
    const account = createAccount(temp.db, makeAccount())
    // The plan on the 10th, the trade back-filled onto the 9th: serialisation order puts the trade first.
    const plan = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: '2026-09-10' }), { by: 'owner' })
    const trade = createCard(
      temp.db,
      makeCardOfKind(account.id, CARD_KINDS.TRADE, { day: '2026-09-09', from_plan_card_id: plan.id }), { by: 'owner' },
    )

    // The precondition this test is about, asserted rather than assumed (ARCHITECTURE.md §7): if the
    // trade were not listed first, a restore in listed order would pass and prove nothing.
    expect(listAllCards(temp.db).map((card) => card.id)).toEqual([trade.id, plan.id])

    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)
    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)
    expect(getCard(temp.db, plan.id)).toEqual(plan)
  })
})

/**
 * **The chain is four cards deep since 0030** (PLAN-1): an analysis, the plan drawn from it, the trade recorded from that
 * plan, the result settling that trade. Each filed on an EARLIER day than the card it points at, so the file lists them
 * exactly backwards — and the two plans are either/or alternatives, which a restore must put back as it found them.
 */
describe('restoring an analysis, the plans drawn from it, a trade and its result', () => {
  it('restores every link and the group when the file lists each card before the one it points at', () => {
    const account = createAccount(temp.db, makeAccount())
    const group = '5c3e0000-0000-4000-8000-000000000001'
    const analysis = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.ANALYSIS, { day: '2026-09-12' }), { by: 'owner' })
    const sell = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: '2026-09-11', analysis_card_id: analysis.id, scenario_group_id: group, scenario_label: 'Sell high', setup_id: 'SP2L@1.0' }), { by: 'owner' })
    const buy = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: '2026-09-11', analysis_card_id: analysis.id, scenario_group_id: group, scenario_label: 'Buy pullback' }), { by: 'owner' })
    const trade = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.TRADE, { day: '2026-09-10', from_plan_card_id: sell.id }), { by: 'owner' })
    const result = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.RESULT, { day: '2026-09-09', settles_card_id: trade.id }), { by: 'owner' })

    // The precondition, asserted: listed in file order, every card comes before the card it points at.
    const listed = listAllCards(temp.db).map((card) => card.id)
    expect(listed.indexOf(result.id)).toBeLessThan(listed.indexOf(trade.id))
    expect(listed.indexOf(trade.id)).toBeLessThan(listed.indexOf(sell.id))
    expect(listed.indexOf(sell.id)).toBeLessThan(listed.indexOf(analysis.id))

    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)
    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    for (const card of [analysis, sell, buy, trade, result]) expect(getCard(temp.db, card.id), card.kind).toEqual(card)
    // A restore writes rows as recorded: the untagged trade does not take its plan's setup on the way back in (D-536).
    expect([getCard(temp.db, sell.id)?.setup_id, getCard(temp.db, trade.id)?.setup_id]).toEqual(['SP2L@1.0', null])
    expect(getCard(temp.db, buy.id)).toMatchObject({ analysis_card_id: analysis.id, scenario_group_id: group, scenario_label: 'Buy pullback' })
  })
})

/**
 * **A backup taken before 0030 still restores** (`data-integrity-reviewer`, PLAN-1): its cards hold none of the three
 * columns, and each must read as null — the reason every later column of the row carries `.default(null)` (D-074).
 * The file is today's with the three keys cut from every card, which is exactly what an older file is.
 */
describe('a backup from before 0030', () => {
  it('restores a plan and the trade recorded from it, each with no scenario and no analysis', () => {
    const account = createAccount(temp.db, makeAccount())
    const plan = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: '2026-09-10' }), { by: 'owner' })
    const trade = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.TRADE, { day: '2026-09-11', from_plan_card_id: plan.id }), { by: 'owner' })
    const taken = takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)

    const file = path.join(taken.backup.directory, 'journal.json')
    const journal = JSON.parse(fs.readFileSync(file, 'utf8')) as { cards: Record<string, unknown>[] }
    const older = { ...journal, cards: journal.cards.map((card) => cardBefore0030(card)) }
    expect(Object.keys(older.cards[0] ?? {})).not.toContain('scenario_group_id')
    fs.writeFileSync(file, JSON.stringify(older))

    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    expect(getCard(temp.db, plan.id)).toEqual(plan)
    expect(getCard(temp.db, plan.id)).toMatchObject({ scenario_group_id: null, scenario_label: null, analysis_card_id: null })
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)
  })
})

describe('a backup whose link breaks D-091 is refused before anything is touched', () => {
  function backupOf(cards: unknown[], accounts: unknown[]) {
    return BackupSchema.safeParse({
      format_version: BACKUP_FORMAT_VERSION,
      created_at: '2026-09-12T15:00:00+03:30',
      accounts,
      cards,
      card_images: [],
    })
  }

  it('refuses a plan drawn from a note, and an either/or group that holds plans of two accounts', () => {
    const [account, other] = [makeAccount(), makeAccount()]
    const note = makeCardOfKind(account.id, CARD_KINDS.NOTE)
    const drawn = makeCardOfKind(account.id, CARD_KINDS.PLAN, { analysis_card_id: note.id })
    expect(backupOf([note, drawn], [account]).error?.issues.map((issue) => issue.message)).toEqual([
      `card ${drawn.id}: a plan can only be drawn from an analysis, and ${note.id} is a note — this backup is damaged`,
    ])

    const group = '5c3e0000-0000-4000-8000-000000000001'
    const [mine, theirs] = [makeCardOfKind(account.id, CARD_KINDS.PLAN, { scenario_group_id: group }), makeCardOfKind(other.id, CARD_KINDS.PLAN, { scenario_group_id: group })]
    expect(backupOf([mine, theirs], [account, other]).error?.issues.map((issue) => issue.message)).toEqual([
      `card ${theirs.id}: its either/or group ${group} holds plans of two accounts — this backup is damaged`,
    ])
  })

  it('refuses a trade recorded from a note', () => {
    const account = makeAccount()
    const note = makeCardOfKind(account.id, CARD_KINDS.NOTE)
    const trade = makeCardOfKind(account.id, CARD_KINDS.TRADE, { from_plan_card_id: note.id })

    const parsed = backupOf([note, trade], [account])

    expect(parsed.success).toBe(false)
    expect(parsed.error?.issues[0]?.message).toBe(
      `card ${trade.id}: a trade can only be recorded from a plan, and ${note.id} is a note — this backup is damaged`,
    )
  })

  it('refuses a trade recorded from a plan the backup does not carry', () => {
    const account = makeAccount()
    const trade = makeCardOfKind(account.id, CARD_KINDS.TRADE, {
      from_plan_card_id: '00000000-0000-4000-8000-00000000dead',
    })

    expect(backupOf([trade], [account]).success).toBe(false)
  })

  it('refuses a trade recorded from another account’s plan', () => {
    const mine = makeAccount()
    const theirs = makeAccount()
    const theirPlan = makeCardOfKind(theirs.id, CARD_KINDS.PLAN)
    const trade = makeCardOfKind(mine.id, CARD_KINDS.TRADE, { from_plan_card_id: theirPlan.id })

    expect(backupOf([theirPlan, trade], [mine, theirs]).error?.issues[0]?.message).toMatch(
      /belongs to a different account — this backup is damaged$/,
    )
  })

  it('accepts a trade recorded from a plan in the same account, in either order', () => {
    const account = makeAccount()
    const plan = makeCardOfKind(account.id, CARD_KINDS.PLAN)
    const trade = makeCardOfKind(account.id, CARD_KINDS.TRADE, { from_plan_card_id: plan.id })

    expect(backupOf([trade, plan], [account]).success).toBe(true)
  })
})

/**
 * **A plan, its trade and the result settling that trade — a chain of three** (0014, day 23B-1c).
 *
 * The two-pass order this file was written for ("no link, then a link") rested on a card linked *to* never
 * linking itself. `settles_card_id` ended that, and a result has no `from_plan_card_id`, so the two passes put
 * it first — before the trade it points at — and refused the backup. Both cases list the deepest card first.
 */
describe('restoring a result and the trade it settles', () => {
  it('restores the whole chain when it is listed in reverse', () => {
    const account = createAccount(temp.db, makeAccount())
    const plan = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: '2026-09-11' }), { by: 'owner' })
    const trade = createCard(
      temp.db,
      makeCardOfKind(account.id, CARD_KINDS.TRADE, { day: '2026-09-10', from_plan_card_id: plan.id }), { by: 'owner' },
    )
    const result = createCard(
      temp.db,
      makeCardOfKind(account.id, CARD_KINDS.RESULT, { day: '2026-09-09', settles_card_id: trade.id }), { by: 'owner' },
    )

    expect(listAllCards(temp.db).map((card) => card.id)).toEqual([result.id, trade.id, plan.id])

    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)
    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    expect(getCard(temp.db, result.id)).toEqual(result)
    expect(getCard(temp.db, trade.id)).toEqual(trade)
    expect(getCard(temp.db, plan.id)).toEqual(plan)
  })

  /** A partial close: two results, one per closing deal, settling one trade — both listed before it. */
  it('restores two results settling one trade', () => {
    const account = createAccount(temp.db, makeAccount())
    const trade = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.TRADE, { day: '2026-09-10' }), { by: 'owner' })
    const first = createCard(
      temp.db,
      makeCardOfKind(account.id, CARD_KINDS.RESULT, { day: '2026-09-09', settles_card_id: trade.id, profit_minor: 526 }), { by: 'owner' },
    )
    const second = createCard(
      temp.db,
      makeCardOfKind(account.id, CARD_KINDS.RESULT, { day: '2026-09-09', settles_card_id: trade.id, loss_minor: 131 }), { by: 'owner' },
    )

    expect(listAllCards(temp.db).map((card) => card.id).at(-1)).toBe(trade.id)

    takeBackup(temp.db, backupsRoot, temp.mediaRoot, AT)
    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, LATER)

    expect(listAllCards(temp.db).filter((card) => card.settles_card_id === trade.id).map((card) => card.id).sort()).toEqual(
      [first.id, second.id].sort(),
    )
  })
})
