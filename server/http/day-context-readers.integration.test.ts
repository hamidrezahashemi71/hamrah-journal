import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { DayContext, DayContextValue } from '../../shared/schemas/day-context.ts'
import type { PrepRunRow } from '../../shared/schemas/prep.ts'
import { exportAnalytics } from '../analytics/export.ts'
import { openDb } from '../db/connection.ts'
import { prepBeside } from '../prep/read.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { addContextProposal } from '../repository/context-proposals.ts'
import { addDayContext, listAllDayContexts, listDayContexts, listReferenceDayContexts, putBackDayContext } from '../repository/day-contexts.ts'
import { makeAccount, makeResultCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { dayContextRoutes } from './day-context-routes.ts'

/**
 * **What an adopted re-check reaches, reader by reader** (UX-10B, D-1019; his plan-mode Q1 of 2026-11-18): from the press it
 * is his call for what comes after; the 09:30 reference — the prep trend, the suggested weights — never reads it. A call
 * from before 0075 has no source and stays one of his.
 *
 * Red-proofs, each against this file alone: `prepBeside` back on `listDayContexts`; the suggestion's range read without
 * `referenceCalls`; `listReferenceDayContexts` written with `<>`; `prepBeside` on every symbol's calls (D-1222).
 */
const DAY = '2026-11-12'
const at = (hhmm: string): string => `${DAY}T${hhmm}:00+03:30`

let temp: TempDb
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari 25K' })).id
})
afterEach(() => { temp.cleanup() })

const owner = (context: DayContextValue, hhmm: string): DayContext =>
  addDayContext(temp.db, { id: testId('ctx'), account_id: accountId, day: DAY, context, set_at: at(hhmm), note: '', source: 'OWNER', symbol: 'XAUUSD' })
const adopted = (context: DayContextValue, hhmm: string): DayContext =>
  addDayContext(temp.db, { id: testId('ctx'), account_id: accountId, day: DAY, context, set_at: at(hhmm), note: '', source: 'RECHECK', measured_at: at(hhmm), symbol: 'XAUUSD' })
/** A call as 0074 left it: no source at all. */
const before0075 = (context: DayContextValue, hhmm: string): void => {
  putBackDayContext(temp.db, { id: testId('ctx'), account_id: accountId, day: DAY, context, set_at: at(hhmm), note: '', source: null, measured_at: null, symbol: null })
}

describe('the day’s reference', () => {
  it('leaves out an adopted re-check, and keeps a call from before 0075', () => {
    before0075('DOWN', '09:00')
    adopted('UP', '12:00')
    expect(listDayContexts(temp.db, accountId, DAY)).toHaveLength(2)
    expect(listReferenceDayContexts(temp.db, accountId, DAY).map((call) => call.context)).toEqual(['DOWN'])
  })
})

describe('the prep trend', () => {
  const run = { account_id: accountId, broker_day: DAY, symbol: 'XAUUSD', label: 'RANGE', ratio_bp: 0 } as unknown as PrepRunRow
  const trend = () => prepBeside(temp.db, { ...run, account_id: accountId }).trend
  const proposal = () => {
    addContextProposal(temp.db, { id: testId('proposal'), account_id: accountId, broker_day: DAY, symbol: 'XAUUSD', label: 'UP', ratio_bp: 7_712, move_atr_hundredths: 1_190, m5_bars: 102, computed_at: at('09:30') })
  }

  it('stays on his call, whatever he adopts later', () => {
    owner('DOWN', '09:40')
    adopted('UP', '12:00')
    expect(trend()).toEqual({ trend: 'DOWN', from: 'CALL' })
  })

  it('on a day whose only call is a re-check, falls to the 09:30 proposal', () => {
    proposal()
    adopted('DOWN', '12:00')
    expect(trend()).toEqual({ trend: 'UP', from: 'PROPOSAL' })
  })

  it('and with no proposal either, to the indicator', () => {
    adopted('DOWN', '12:00')
    expect(trend()).toEqual({ trend: 'RANGE', from: 'INDICATOR' })
  })

  /** DAY-SYMBOLS-1 (D-1222): gold's run follows gold's call; a call on another symbol is not one of its day. */
  it('stays on the run’s own symbol, whatever another symbol is called', () => {
    const dow = (hhmm: string) => addDayContext(temp.db, { id: testId('ctx'), account_id: accountId, day: DAY, context: 'UP', set_at: at(hhmm), note: '', source: 'OWNER', symbol: 'US30' })
    dow('09:35')
    expect(trend()).toEqual({ trend: 'RANGE', from: 'INDICATOR' })
    owner('DOWN', '09:40')
    dow('09:50')
    expect(trend()).toEqual({ trend: 'DOWN', from: 'CALL' })
  })

  it('reads a call from before 0075 as his', () => {
    before0075('DOWN', '09:40')
    expect(trend()).toEqual({ trend: 'DOWN', from: 'CALL' })
  })
})

describe('«آمار»’s suggested weights', () => {
  const suggestion = async () => {
    const routes = dayContextRoutes({ db: temp.db, now: () => new Date(at('16:00')), newId: () => crypto.randomUUID() })
    return (await (await routes.request(`/accounts/${accountId}/suggestion`)).json()) as { AGAINST: { n_bucket: number; n_with: number } }
  }

  it('judge a fill by the 09:30 reference, never by a re-check adopted before it', async () => {
    owner('UP', '09:00')
    adopted('DOWN', '09:30')
    const trade = createCard(temp.db, makeTradeCard(accountId, { day: DAY, occurred_at: at('10:00'), direction: 'LONG' }), BY_OWNER)
    createCard(temp.db, makeResultCard(accountId, { day: DAY, occurred_at: at('10:05'), settles_card_id: trade.id, profit_minor: 900, loss_minor: 0 }), BY_OWNER)
    expect(await suggestion()).toMatchObject({ AGAINST: { n_bucket: 0, n_with: 1 } })
  })
})

describe('the export’s context_source_in_force', () => {
  let root: string
  beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-ux10b-readers-')) })
  afterEach(() => { fs.rmSync(root, { recursive: true, force: true }) })

  function rowOf(cardId: string): Record<string, string> {
    const reader = openDb(temp.dbFile, { readonly: true })
    try {
      const { folder } = exportAnalytics({ db: reader, exportRoot: root, accountId, from: null, to: null, today: DAY, tempName: `readers-${cardId}` })
      const [header, ...lines] = fs.readFileSync(path.join(folder, 'v_trades_enriched.csv'), 'utf8').split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
      const rows = lines.map((cells) => Object.fromEntries((header ?? []).map((name, index) => [name, cells[index] ?? '<missing>'])))
      const row = rows.find((one) => one.card_id === cardId)
      if (row === undefined) throw new Error('the trade is not in the export')
      return row
    } finally {
      reader.close()
    }
  }
  const trade = (hhmm: string) => createCard(temp.db, makeTradeCard(accountId, { day: DAY, occurred_at: at(hhmm) }), BY_OWNER).id

  it('says which call stood at each fill: an earlier fill stays judged by his, a later one by what he adopted', () => {
    owner('UP', '09:00')
    const earlier = trade('10:00')
    adopted('DOWN', '12:00')
    const later = trade('13:00')
    expect([rowOf(earlier).context_in_force, rowOf(earlier).context_source_in_force]).toEqual(['UP', 'OWNER'])
    expect([rowOf(later).context_in_force, rowOf(later).context_source_in_force]).toEqual(['DOWN', 'RECHECK'])
  })

  it('is empty for a call from before 0075, and with no call at all', () => {
    const none = trade('08:00')
    before0075('UP', '09:00')
    const old = trade('10:00')
    expect(rowOf(none).context_source_in_force).toBe('')
    expect([rowOf(old).context_in_force, rowOf(old).context_source_in_force]).toEqual(['UP', ''])
  })
})

describe('a new call must name where it came from', () => {
  it('is refused without one, whatever its caller’s types said', () => {
    const nameless = { id: testId('ctx'), account_id: accountId, day: DAY, context: 'UP', set_at: at('09:00'), note: '', symbol: 'XAUUSD' } as unknown as Parameters<typeof addDayContext>[1]
    expect(() => addDayContext(temp.db, nameless)).toThrow(/must name its source/)
    expect(listAllDayContexts(temp.db)).toEqual([])
  })
})

/** DAY-SYMBOLS-1 (0095, D-1216): only a row a restore puts back may name no symbol — never a new call. */
describe('a new call must name the symbol it is about', () => {
  it('is refused without one, or with null, whatever its caller’s types said — and is written with the one it names', () => {
    const call = { id: testId('ctx'), account_id: accountId, day: DAY, context: 'UP', set_at: at('09:00'), note: '', source: 'OWNER' } as const
    expect(() => addDayContext(temp.db, call as unknown as Parameters<typeof addDayContext>[1])).toThrow(/must name its symbol/)
    expect(() => addDayContext(temp.db, { ...call, symbol: null } as unknown as Parameters<typeof addDayContext>[1])).toThrow(/must name its symbol/)
    expect(listAllDayContexts(temp.db)).toEqual([])
    addDayContext(temp.db, { ...call, id: testId('ctx'), symbol: 'US30' })
    expect(listAllDayContexts(temp.db).map((row) => row.symbol)).toEqual(['US30'])
  })
})
