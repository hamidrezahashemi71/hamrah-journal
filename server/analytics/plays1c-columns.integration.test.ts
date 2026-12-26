import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { openDb, type Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportAnalytics } from './export.ts'

/**
 * **PLAYS-1C's four columns, in the export** (D-1001, D-1003) — after `setup_version` (C6). Each R marked with what it
 * stands on, each trade with none with why, and a risk typed afterwards with the R it gives, in a column of its own:
 * `r` and `risk_at_entry` are the stop's and nothing else. XAUUSD at 0.02 lot: the stop 4.71 below the entry risks 9.42;
 * every trade here closes at −6.00 — so −0.64R by its stop, −1.20R by a typed 5.00.
 *
 * Red-proofs, each against this file alone: `r` read from the typed risk (`initialRiskMinor` given it); the basis read
 * from the trade's own clock rather than the stop's broker stamp.
 */
const DAY = '2026-11-12'
const at = (hhmm: string): string => `${DAY}T${hhmm}:00+03:30`
const broker = (hhmmss: string): string => `${DAY}T${hhmmss}`
let temp: TempDb
let reader: Db | null = null
let root: string
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-plays1c-analytics-'))
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari 25K' })).id
})
afterEach(() => {
  reader?.close()
  temp.cleanup()
  fs.rmSync(root, { recursive: true, force: true })
})

function tradeRows(): Record<string, string>[] {
  reader?.close()
  reader = openDb(temp.dbFile, { readonly: true })
  const { folder } = exportAnalytics({ db: reader, exportRoot: root, accountId, from: null, to: null, today: DAY, tempName: 'plays1c' })
  const [header, ...lines] = fs.readFileSync(path.join(folder, 'v_trades_enriched.csv'), 'utf8').split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
  return lines.map((cells) => Object.fromEntries((header ?? []).map((name, index) => [name, cells[index] ?? '<missing>'])))
}

let ticket = 7_000
function trade(hhmm: string, overrides: Partial<Card>, closed = true): Card {
  ticket += 1
  const { risk_typed_minor: typed = null, risk_typed_at: typedAt = null, ...rest } = overrides
  const made = createCard(temp.db, makeTradeCard(accountId, { day: DAY, occurred_at: at(hhmm), mt5_ticket: `DEAL:${String(ticket)}`, mt5_broker_time: broker(`${hhmm}:00`), ...rest }), BY_OWNER)
  // As the writer leaves it — a create may not carry a typed risk (`assertCreateAllowed`).
  if (typed !== null) temp.db.prepare('UPDATE cards SET risk_typed_minor = ?, risk_typed_at = ? WHERE id = ?').run(typed, typedAt, made.id)
  if (closed) createCard(temp.db, makeResultCard(accountId, { day: DAY, occurred_at: at(hhmm.replace(/:(\d)\d$/, ':$15')), settles_card_id: made.id, loss_minor: 600 }), BY_OWNER)
  return made
}
const COLUMNS = ['risk_at_entry', 'r', 'risk_typed', 'r_basis', 'r_missing', 'r_typed'] as const

describe('the export’s PLAYS-1C columns', () => {
  it('marks each R with its basis, each trade with none with its cause, and a typed risk apart from r', () => {
    const order = trade('10:00', { stop_source: 'ORDER', stop_set_broker_time: broker('10:00:00') })
    const later = trade('10:10', { stop_source: 'RECORDER', stop_set_broker_time: broker('10:10:24') })
    const typedStop = trade('10:20', {})
    const typedRisk = trade('10:30', { stop_price_scaled: null, target_price_scaled: null, risk_typed_minor: 500, risk_typed_at: at('15:00') })
    const unseen = trade('10:40', { stop_price_scaled: null, target_price_scaled: null, startup_stop_scaled: 438_941 })
    const noVolume = trade('10:50', { volume_lots_hundredths: null })
    const open = trade('11:00', { stop_price_scaled: null, target_price_scaled: null }, false)

    const rows = tradeRows()
    const of = (card: Card) => {
      const row = rows.find((one) => one.card_id === card.id)
      return COLUMNS.map((name) => row?.[name])
    }
    expect(of(order)).toEqual(['9.42', '-0.64', '', 'STOP_AT_ENTRY', '', ''])
    expect(of(later)).toEqual(['9.42', '-0.64', '', 'STOP_LATER', '', ''])
    expect(of(typedStop)).toEqual(['9.42', '-0.64', '', 'STOP_UNTIMED', '', ''])
    expect(of(typedRisk)).toEqual(['', '', '5.00', 'TYPED_LATER', 'NO_STOP', '-1.20'])
    expect(of(unseen)).toEqual(['', '', '', '', 'STOP_LATER_UNSEEN', ''])
    expect(of(noVolume)).toEqual(['', '', '', '', 'RISK_UNKNOWN', ''])
    expect(of(open)).toEqual(['', '', '', '', 'NO_STOP', ''])
    expect(Object.keys(rows[0] ?? {}).slice(-14)).toEqual(['setup_name', 'setup_version', 'risk_typed', 'r_basis', 'r_missing', 'r_typed', 'swap', 'commission', 'context_source_in_force', 'entry_trigger', 'mood_after', 'tags', 'setup_named_after_close', 'order_part'])
  })

  it('keeps a stop the sync records after he typed a risk as the trade’s R — the typed one stays beside it, apart', () => {
    const typed = trade('10:30', { stop_price_scaled: null, target_price_scaled: null, risk_typed_minor: 500, risk_typed_at: at('15:00') })
    temp.db.prepare('UPDATE cards SET stop_price_scaled = 438941, stop_source = ?, stop_set_broker_time = ? WHERE id = ?').run('RECORDER', broker('10:30:40'), typed.id)
    const row = tradeRows().find((one) => one.card_id === typed.id)
    expect(COLUMNS.map((name) => row?.[name])).toEqual(['9.42', '-0.64', '5.00', 'STOP_LATER', '', '-1.20'])
  })
})
