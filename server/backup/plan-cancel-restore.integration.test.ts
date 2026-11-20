import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import { PlanConditionEventSchema } from '../../shared/schemas/plan-condition.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { closeOwn, getClosure } from '../repository/plan-closures.ts'
import { addPlanConditionEvent, listAllPlanConditionEvents } from '../repository/plan-condition-events.ts'
import { makeAccount, makeCardOfKind, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0079 across a backup and a restore** (PLAN-CANCEL-1A): a plan's structural cancel, its reason and its own expiry, the
 * touch the engine kept with its side, and the closure it caused come back exactly — a backup that dropped `cancel_when`
 * would be refused at its own restore by the table's CHECK (data-integrity-reviewer's M4). A file from before 0079 holds
 * none of them and restores with each null.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-20T19:00:00+03:30')
const DAY = '2026-11-20'
const BAR = Date.UTC(2026, 10, 20, 10, 41) / 1000

function journal() {
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: 53_196_379 }))
  const plan = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
    day: DAY, symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 358_250, stop_price_scaled: null, target_price_scaled: null,
    structural_cancel_price_scaled: 356_000, structural_cancel_reason: 'اگر قیمت بدون برگشت تا آنجا بریزد', plan_expiry_broker_minute: 13 * 60,
  }), BY_OWNER)
  addPlanConditionEvent(temp.db, PlanConditionEventSchema.parse({
    id: testId('event'), account_id: account.id, card_id: plan.id, symbol: 'XAUUSD', side: 'SHORT', condition: 'STRUCTURAL_CANCEL', invalidation_kind: null,
    fired_time: BAR + 60, bar_time: BAR, level_scaled: 356_000, price_scaled: 355_990, price_scale: 100, broker_offset_minutes: 120, broker_day: DAY,
    detected_at: '2026-11-20T12:13:00+03:30', cancel_when: 'LE',
  }))
  closeOwn(temp.db, plan.id, 'STRUCTURAL', { id: testId('closure'), at: '2026-11-20T12:13:00+03:30', closedAt: '2026-11-20T12:12:00+03:30' }, { by: 'system' })
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { plan, backUp, restore }
}

describe('0079 across a restore', () => {
  it('comes back exactly: the plan’s three fields, the touch with its side, the closure it caused', () => {
    const { plan, backUp, restore } = journal()
    const before = { card: getCard(temp.db, plan.id), events: listAllPlanConditionEvents(temp.db), closure: getClosure(temp.db, plan.id) }
    const { name } = backUp()
    restore(name)
    expect({ card: getCard(temp.db, plan.id), events: listAllPlanConditionEvents(temp.db), closure: getClosure(temp.db, plan.id) }).toEqual(before)
    expect(before.events[0]?.cancel_when).toBe('LE')
    expect(before.closure?.source).toBe('STRUCTURAL')
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a backup from before 0079 with each new field null', () => {
    const { plan, backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const json = JSON.parse(fs.readFileSync(file, 'utf8')) as { cards: Record<string, unknown>[]; plan_condition_events: Record<string, unknown>[]; plan_closures: Record<string, unknown>[] }
    const older = {
      ...json,
      cards: json.cards.map((card) => Object.fromEntries(Object.entries(card).filter(([column]) => !column.startsWith('structural_cancel_') && column !== 'plan_expiry_broker_minute'))),
      plan_condition_events: [],
      plan_closures: [],
    }
    expect(BackupSchema.safeParse(older).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(older))
    restore(stored.name)
    expect(getCard(temp.db, plan.id)).toMatchObject({ structural_cancel_price_scaled: null, structural_cancel_reason: null, plan_expiry_broker_minute: null })
  })
})
