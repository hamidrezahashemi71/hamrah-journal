import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { MechanicalPlay } from '../../shared/schemas/sim-player.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard, updateCard } from '../repository/cards.ts'
import { addMechanicalPlay, listAllMechanicalPlays } from '../repository/mechanical-plays.ts'
import { MechanicalNotEditable } from '../repository/mechanical-refusals.ts'
import { addSimPlayer, listAllSimPlayers } from '../repository/sim-players.ts'
import { INSTANT, makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0055 across a backup and a restore** (SIM-4, D-882): the twin's marker and its plays come back exactly — so its cards
 * are still the player's, never editable as his (scope-warden's reason to keep the backup); a file from before 0055
 * restores with neither; a damaged file is refused before anything is touched. In the simulator's journal: his refuses
 * a SIM account outright (SIM-D7).
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-01T22:00:00+03:30')

function journal() {
  const his = createAccount(temp.db, makeAccount({ name: 'Sim', account_type: 'SIM', mt5_account_number: 10_000_001 })).id
  const twin = createAccount(temp.db, makeAccount({ name: 'Mechanical · Sim', account_type: 'SIM', mt5_account_number: 10_500_001 })).id
  addSimPlayer(temp.db, 'SIM', { account_id: twin, of_account_id: his, is_on: true, switched_at: INSTANT, created_at: INSTANT })
  const plan = createCard(temp.db, makeCardOfKind(twin, CARD_KINDS.PLAN, { day: '2026-10-06', symbol: 'XAUUSD', direction: 'LONG', mt5_ticket: 'ORDER:5500001', plan_source: 'PENDING_ORDER' }), { by: 'system' })
  const base: MechanicalPlay = {
    id: crypto.randomUUID(), account_id: twin, symbol: 'XAUUSD', signal_time: 1_791_282_720, key_time: 1_791_282_780, broker_day: '2026-10-06', side: 'LONG',
    context: 'RANGE', price_scale: 100, e1_scaled: 413_701, sl_scaled: 413_087, tp_scaled: 414_927, atr_scaled: 203, decision: 'TAKE', reason: null,
    lots_hundredths: 162, risk_minor: 9947, order_ticket: 'ORDER:5500001', plan_card_id: plan.id, decided_at: INSTANT,
  }
  addMechanicalPlay(temp.db, base)
  addMechanicalPlay(temp.db, { ...base, id: crypto.randomUUID(), signal_time: 1_791_283_500, key_time: 1_791_283_560, decision: 'SKIP', reason: 'HOLDING', lots_hundredths: null, risk_minor: null, order_ticket: null, plan_card_id: null })
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name, 'SIM')
  return { plan, backUp, restore }
}

const rewrite = (directory: string, change: (file: Record<string, unknown>) => Record<string, unknown>): void => {
  const file = path.join(directory, 'journal.json')
  fs.writeFileSync(file, JSON.stringify(change(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>)))
}

describe('0055 across a restore', () => {
  it('comes back exactly — the twin still the player\'s, its cards still refused to him', () => {
    const { plan, backUp, restore } = journal()
    const before = { players: listAllSimPlayers(temp.db), plays: listAllMechanicalPlays(temp.db) }
    const { name } = backUp()
    restore(name)
    expect({ players: listAllSimPlayers(temp.db), plays: listAllMechanicalPlays(temp.db) }).toEqual(before)
    expect(() => updateCard(temp.db, plan.id, { body: 'mine' }, INSTANT, { by: 'owner' })).toThrow(MechanicalNotEditable)
  })

  it('restores a file from before 0055 with neither list', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    rewrite(stored.directory, (file) => Object.fromEntries(Object.entries(file).filter(([key]) => key !== 'sim_players' && key !== 'mechanical_plays')))
    restore(stored.name)
    expect([listAllSimPlayers(temp.db), listAllMechanicalPlays(temp.db)]).toEqual([[], []])
  })

  it('refuses, before touching anything, a play that names no twin of the file, or a plan it does not hold', () => {
    const { backUp } = journal()
    const stored = backUp()
    const file = JSON.parse(fs.readFileSync(path.join(stored.directory, 'journal.json'), 'utf8')) as Record<string, unknown>
    const without = { ...file, sim_players: [] }
    expect(BackupSchema.safeParse(without).success).toBe(false)
    const plays = file.mechanical_plays as Record<string, unknown>[]
    const orphan = { ...file, mechanical_plays: plays.map((play) => ({ ...play, plan_card_id: play.plan_card_id === null ? null : crypto.randomUUID() })) }
    expect(BackupSchema.safeParse(orphan).success).toBe(false)
    expect(BackupSchema.safeParse(file).success).toBe(true)
  })
})
