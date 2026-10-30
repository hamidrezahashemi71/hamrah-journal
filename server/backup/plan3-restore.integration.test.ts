import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { PlanSources } from '../../shared/schemas/plan-sources.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, getCard, updateCard } from '../repository/cards.ts'
import { cardBefore0051 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard, makeTradeCard, POSITION } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0051 across a backup and a restore** (PLAN-3, D-838): a built plan's grade, derivation and rules, and a trade's
 * copied grade, ride on the cards — a backup that left one out would lose it at the first restore. A file from before
 * 0051 holds none of them, and restores with none.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-30T22:00:00+03:30')
const SOURCES: PlanSources = {
  symbol: 'XAUUSD', direction: 'SHORT', atr_scaled: 150, family: 'BLSH', level: { source: 'PREV_DAY_HIGH', scaled: 417_660 }, structure_scaled: 417_660,
  stop: { k_hundredths: 100, scaled: 417_810 }, target: { rule: 'MEASURED_MOVE', from: 'SESSION_LOW', from_scaled: 418_000, scaled: 417_320 },
  lots_hundredths: 2, grade: { rule: 'C', reason: 'NEWS' }, proposal: { grade: 'B', why: 'روز رنج است.' },
}
const RULES = { invalidation_kind: 'TRADES_BEYOND', invalidation_level_scaled: 417_660, at_1r_action: 'PARTIAL_BREAKEVEN', leg2_condition: 'NONE', exit_by_minute: 1_170 } as const

function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari 25K' }))
  const plan = createCard(temp.db, makeCard(account.id, {
    kind: 'PLAN', ...POSITION, direction: 'SHORT', entry_price_scaled: 417_660, stop_price_scaled: 417_810, target_price_scaled: 417_320,
    grade: 'C', plan_sources: SOURCES, ...RULES,
  }), BY_OWNER)
  const trade = createCard(temp.db, makeTradeCard(account.id, { grade: 'C' }), BY_OWNER)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { plan, trade, backUp, restore }
}

describe('0051 across a restore', () => {
  it('comes back exactly: the grade, the derivation as an object and the five rules', () => {
    const { plan, trade, backUp, restore } = journal()
    const { name } = backUp()
    updateCard(temp.db, plan.id, { grade: 'A' }, '2026-10-30T22:30:00+03:30', BY_OWNER)

    restore(name)

    expect(getCard(temp.db, plan.id)).toMatchObject({ grade: 'C', plan_sources: SOURCES, ...RULES })
    expect(getCard(temp.db, trade.id)?.grade).toBe('C')
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a backup from before 0051 with none of the seven', () => {
    const { plan, backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { cards, ...rest } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    const before0051 = { ...rest, cards: (cards as Record<string, unknown>[]).map((card) => cardBefore0051(card)) }
    expect(BackupSchema.safeParse(before0051).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0051))

    restore(stored.name)

    expect(getCard(temp.db, plan.id)).toMatchObject({ grade: null, plan_sources: null, invalidation_kind: null, invalidation_level_scaled: null, at_1r_action: null, leg2_condition: null, exit_by_minute: null })
  })
})
