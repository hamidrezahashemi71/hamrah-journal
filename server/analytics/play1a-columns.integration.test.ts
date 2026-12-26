import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { openDb, type Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { markMissed, setHypoOutcome } from '../repository/plan-missed.ts'
import { createSetup } from '../repository/setups.ts'
import { makeAccount, makeCard, makeTradeCard, POSITION } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportAnalytics } from './export.ts'

/**
 * **PLAY-1A's columns, in the export** (D-991, D-994) — every cell by hand. A play is a setup's name: `PLAY-1` in two
 * versions, the built-in «Main» (`Main`, no version — HOUG-1, D-1026), and a card naming none (both empty). A missed plan's hypothetical R by
 * its own prices — `POSITION` risks 4.71 to make 9.42, so TARGET is +2.00 and STOP −1.00; NEITHER and AMBIGUOUS empty,
 * never 0. Red-proof, against this file alone: `hypo_r` written for a NEITHER as 0.
 */
const DAY = '2026-11-12'
const AT = '2026-11-12T08:00:00.000Z'
let temp: TempDb
let reader: Db | null = null
let root: string
beforeEach(() => {
  temp = makeTempDb()
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-play1a-analytics-'))
})
afterEach(() => {
  reader?.close()
  temp.cleanup()
  fs.rmSync(root, { recursive: true, force: true })
})

function rowsOf(accountId: string, view: string): Record<string, string>[] {
  reader?.close()
  reader = openDb(temp.dbFile, { readonly: true })
  const { folder } = exportAnalytics({ db: reader, exportRoot: root, accountId, from: null, to: null, today: DAY, tempName: view })
  const [header, ...lines] = fs.readFileSync(path.join(folder, `${view}.csv`), 'utf8').split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
  return lines.map((cells) => Object.fromEntries((header ?? []).map((name, index) => [name, cells[index] ?? '<missing>'])))
}
const pick = (rows: Record<string, string>[], id: string, names: readonly string[]) => {
  const row = rows.find((one) => one.card_id === id)
  return Object.fromEntries(names.map((name) => [name, row?.[name]]))
}
const PLAY = ['setup', 'setup_name', 'setup_version']
const owner = { by: 'owner' } as const

describe('the export’s PLAY-1A columns', () => {
  it('spells a trade’s play as its setup’s name, the version apart — the built-in `Main`, a card naming none empty', () => {
    const account = createAccount(temp.db, makeAccount({ name: 'Play 1A' }))
    const v1 = createSetup(temp.db, 'p1v1', { name: 'PLAY-1', version: '1', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: 'TREND', checklist: [] }, AT)
    const v2 = createSetup(temp.db, 'p1v2', { name: 'PLAY-1', version: '2', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: 'TREND', checklist: [] }, AT)
    const trade = (at: string, setup_id: string | null) => createCard(temp.db, makeTradeCard(account.id, { day: DAY, occurred_at: `${DAY}T${at}:00+03:30`, setup_id }), owner)
    const one = trade('10:00', v1.id)
    const two = trade('10:10', v2.id)
    const none = trade('10:20', 'NONE')
    const blank = trade('10:30', null)

    const rows = rowsOf(account.id, 'v_trades_enriched')
    expect(pick(rows, one.id, PLAY)).toEqual({ setup: 'PLAY-1 v1', setup_name: 'PLAY-1', setup_version: '1' })
    expect(pick(rows, two.id, PLAY)).toEqual({ setup: 'PLAY-1 v2', setup_name: 'PLAY-1', setup_version: '2' })
    expect(pick(rows, none.id, PLAY)).toEqual({ setup: 'Main', setup_name: 'Main', setup_version: '' })
    expect(pick(rows, blank.id, PLAY)).toEqual({ setup: '', setup_name: '', setup_version: '' })
  })

  it('gives a plan its play, and a missed plan its hypothetical R by its own prices — empty, never 0, where unknown', () => {
    const account = createAccount(temp.db, makeAccount({ name: 'Play 1A plans' }))
    createSetup(temp.db, 't3id', { name: 'T-3ID', version: '0.1', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [] }, AT)
    const plan = (at: string) => createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, occurred_at: `${DAY}T${at}:00+03:30`, ...POSITION, setup_id: 't3id' }), owner)
    const missed = (at: string, verdict: 'TARGET' | 'STOP' | 'NEITHER' | 'AMBIGUOUS' | null) => {
      const card = plan(at)
      markMissed(temp.db, card.id, { utc: `${DAY}T07:00:00.000Z`, withOffset: `${DAY}T10:30:00+03:30` }, owner)
      if (verdict !== null) expect(setHypoOutcome(temp.db, card.id, verdict, `${DAY}T09:00:00.000Z`)).toBe(true)
      return card
    }
    const target = missed('09:00', 'TARGET')
    const stop = missed('09:10', 'STOP')
    const neither = missed('09:20', 'NEITHER')
    const ambiguous = missed('09:30', 'AMBIGUOUS')
    const unread = missed('09:40', null)
    const open = plan('09:50')

    const rows = rowsOf(account.id, 'v_plans_enriched')
    const R = [...PLAY, 'hypo_outcome', 'hypo_r']
    expect(pick(rows, target.id, R)).toEqual({ setup: 'T-3ID v0.1', setup_name: 'T-3ID', setup_version: '0.1', hypo_outcome: 'TARGET', hypo_r: '2.00' })
    expect(pick(rows, stop.id, R)).toMatchObject({ hypo_outcome: 'STOP', hypo_r: '-1.00' })
    for (const card of [neither, ambiguous, unread, open]) expect(pick(rows, card.id, ['hypo_r'])).toEqual({ hypo_r: '' })
    // after `triggered_at`, as every new column is (C6: no column moves)
    const keys = Object.keys(rows[0] ?? {})
    expect(keys.slice(keys.indexOf('triggered_at'))).toEqual(['triggered_at', 'setup_name', 'setup_version', 'hypo_r', 'target2', 'part1_lots'])
  })
})
