import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, listAllCards } from '../repository/cards.ts'
import { markTriggered } from '../repository/plan-trigger.ts'
import { addPrepRun, listAllPrepRuns } from '../repository/prep.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0068 across a backup and a restore** (UX-8, D-978, D-979; data-integrity-reviewer's ask): a prep plan's
 * `trigger_required` and its stamp, an AUTO_1R target, and a prep run's 09:30 close ride with their rows; a file from
 * before 0068 restores with all four NULL; a file that stamps a plan not made from a prep level is refused before
 * anything is touched.
 */
const NOW = new Date(2026, 10, 11, 12, 0)
const DAY = '2026-11-11'
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

function journal() {
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: 53_238_766 })).id
  const prep = createCard(temp.db, makeCard(account, { kind: 'ANALYSIS', body: 'پرپ خودکار 09:30', timeframe: 'M5', day: DAY }), BY_OWNER)
  addPrepRun(temp.db, {
    id: randomUUID(), account_id: account, broker_day: DAY, symbol: 'XAUUSD', label: 'UP', ratio_bp: 7_000, move_atr_hundredths: 450, atr5_scaled: 427,
    atr1_scaled: 162, m5_bars: 102, computed_at_broker: `${DAY}T09:30:00`, imported_at: INSTANT, source: 'indicator', card_id: prep.id, close_last_scaled: 410_013,
  }, [])
  const plan = createCard(temp.db, makeCard(account, {
    kind: 'PLAN', body: 'ورود ≈ 4134.39', symbol: 'XAUUSD', direction: 'LONG', analysis_card_id: prep.id, trigger_required: 1,
    entry_price_scaled: 413_439, stop_price_scaled: 413_012, target_price_scaled: 413_866, target_rule: 'AUTO_1R', day: DAY,
  }), BY_OWNER)
  markTriggered(temp.db, plan.id, '2026-11-11T08:12:30.000Z')
  const marks = () => listAllCards(temp.db).filter((card) => card.id === plan.id).map((card) => [card.trigger_required, card.triggered_at, card.target_rule])
  const closes = () => listAllPrepRuns(temp.db).map((run) => run.close_last_scaled)
  return { plan, marks, closes }
}

describe('0068 across a restore', () => {
  it('comes back exactly', () => {
    const { marks, closes } = journal()
    const before = [marks(), closes()]
    const { name } = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
    expect([marks(), closes()]).toEqual(before)
    expect(before).toEqual([[[1, '2026-11-11T08:12:30.000Z', 'AUTO_1R']], [410_013]])
  })

  it('restores a file from before 0068 with all four NULL', () => {
    const { marks, closes } = journal()
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown> & { cards: Record<string, unknown>[]; prep_runs: Record<string, unknown>[] }
    const without = (row: Record<string, unknown>, columns: readonly string[]) => Object.fromEntries(Object.entries(row).filter(([column]) => !columns.includes(column)))
    const before0068 = {
      ...backup,
      cards: backup.cards.map((card) => without(card, ['trigger_required', 'triggered_at', 'target_rule'])),
      prep_runs: backup.prep_runs.map((run) => without(run, ['close_last_scaled'])),
    }
    expect(BackupSchema.safeParse(before0068).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0068))
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect([marks(), closes()]).toEqual([[[null, null, null]], [null]])
  })

  it('refuses a file that stamps a plan not made from a prep level', () => {
    const { plan } = journal()
    const backup = exportJournal(temp.db, NOW)
    const stamped = { ...backup, cards: backup.cards.map((card) => (card.id === plan.id ? { ...card, trigger_required: null } : card)) }
    expect(BackupSchema.safeParse(stamped).success).toBe(false)
  })
})
