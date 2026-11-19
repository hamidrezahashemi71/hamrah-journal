import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { openDb, type Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { addDayMood } from '../repository/day-moods.ts'
import { recordEntryTrigger } from '../repository/entry-triggers.ts'
import { makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportAnalytics } from './export.ts'

/**
 * **HOUG-1's two columns, in the export** (D-1024) — every cell by hand. `entry_trigger` is the frozen answer on the
 * position's first leg; `mood_after` the first mood on the closing result's tab at or after it — the LAST part of a
 * split close, and a close filed the day after the trade (the account's moods, not the trade's day's). Empty: open, not
 * answered, a later leg. Red-proof, against this file alone: `mood_after` read from the trade's own day's moods only
 * (the overnight close came back empty).
 */
const DAY = '2026-11-19'
const NEXT = '2026-11-20'
let temp: TempDb
let reader: Db | null = null
let root: string
beforeEach(() => {
  temp = makeTempDb()
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-houg1-analytics-'))
})
afterEach(() => {
  reader?.close()
  temp.cleanup()
  fs.rmSync(root, { recursive: true, force: true })
})

function rowsOf(accountId: string): Record<string, string>[] {
  reader?.close()
  reader = openDb(temp.dbFile, { readonly: true })
  const { folder } = exportAnalytics({ db: reader, exportRoot: root, accountId, from: null, to: null, today: NEXT, tempName: 'v_trades_enriched' })
  const [header, ...lines] = fs.readFileSync(path.join(folder, 'v_trades_enriched.csv'), 'utf8').split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
  return lines.map((cells) => Object.fromEntries((header ?? []).map((name, index) => [name, cells[index] ?? '<missing>'])))
}
const pick = (rows: Record<string, string>[], id: string) => {
  const row = rows.find((one) => one.card_id === id)
  return { entry_trigger: row?.entry_trigger, mood_after: row?.mood_after }
}
const synced = { by: 'sync' } as const
let sort = 0

describe('the export’s HOUG-1 columns', () => {
  it('give the position’s first leg his answers at its closing result — the last part, and a close filed the next day', () => {
    const account = createAccount(temp.db, makeAccount({ name: 'Houg 1' }))
    const trade = (ticket: string, at: string, volume: number) =>
      createCard(temp.db, makeTradeCard(account.id, { day: DAY, occurred_at: `${DAY}T${at}:00+03:30`, mt5_ticket: ticket, volume_lots_hundredths: volume, sort_index: ++sort }), synced)
    const close = (settles: string, day: string, at: string, volume: number) => createCard(temp.db, makeResultCard(account.id, {
      day, occurred_at: `${day}T${at}:00+03:30`, mt5_ticket: `DEAL:${String(9000 + sort)}`, settles_card_id: settles, closed_volume_lots_hundredths: volume, profit_minor: 0, loss_minor: 3100, sort_index: ++sort,
    }), synced)
    const mood = (day: string, at: string, value: 'CALM' | 'TIRED' | 'ANGRY') =>
      addDayMood(temp.db, { id: `00000000-0000-4000-8000-${String(++sort).padStart(12, '0')}`, account_id: account.id, broker_day: day, at, mood: value, note: null })

    const split = trade('DEAL:1', '10:00', 330)
    close(split.id, DAY, '10:30', 165)
    close(split.id, DAY, '11:00', 165)
    mood(DAY, '2026-11-19T07:10:00.000Z', 'CALM') // 10:40 his — after the first part, before the close
    mood(DAY, '2026-11-19T07:35:00.000Z', 'ANGRY') // 11:05 his — the answer at the last part
    recordEntryTrigger(temp.db, { card_id: split.id, account_id: account.id, entry_trigger: 'RECOVER_LOSS', answered_at: '2026-11-19T11:06:00+03:30' })

    const overnight = trade('DEAL:2', '16:00', 100)
    close(overnight.id, NEXT, '09:00', 100)
    mood(NEXT, '2026-11-20T05:40:00.000Z', 'TIRED') // 09:10 his, on the next tab

    const open = trade('DEAL:3', '17:00', 100)

    // A pyramid whose leg 2 is filed two days after leg 1 — outside leg 1's window — netting: both closes settle leg 1.
    // Leg 1's row reads the mood after the SECOND close (data-integrity-reviewer's M1), and leg 2's row stays empty.
    const pyramid = createCard(temp.db, makeTradeCard(account.id, { day: '2026-11-16', occurred_at: '2026-11-16T10:00:00+03:30', mt5_ticket: 'DEAL:5', pyramid_id: 'DEAL:5', leg_index: 1, volume_lots_hundredths: 100, sort_index: ++sort }), synced)
    const add = createCard(temp.db, makeTradeCard(account.id, { day: '2026-11-18', occurred_at: '2026-11-18T10:00:00+03:30', mt5_ticket: 'DEAL:6', pyramid_id: 'DEAL:5', leg_index: 2, volume_lots_hundredths: 100, sort_index: ++sort }), synced)
    close(pyramid.id, '2026-11-18', '11:00', 100)
    close(pyramid.id, '2026-11-18', '12:00', 100)
    mood('2026-11-18', '2026-11-18T07:40:00.000Z', 'CALM') // 11:10 his — after the first part
    mood('2026-11-18', '2026-11-18T08:40:00.000Z', 'TIRED') // 12:10 his — the answer at the close

    const rows = rowsOf(account.id)
    expect(pick(rows, pyramid.id)).toEqual({ entry_trigger: '', mood_after: 'TIRED' })
    expect(pick(rows, add.id)).toEqual({ entry_trigger: '', mood_after: '' })
    expect(pick(rows, split.id)).toEqual({ entry_trigger: 'RECOVER_LOSS', mood_after: 'ANGRY' })
    expect(pick(rows, overnight.id)).toEqual({ entry_trigger: '', mood_after: 'TIRED' })
    expect(pick(rows, open.id)).toEqual({ entry_trigger: '', mood_after: '' })
  })
})
